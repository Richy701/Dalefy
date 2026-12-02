import path from "path"
import { mobilePreviewPlugin, nativeWebResolution } from "./mobile-preview/vite-plugin.ts"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { VitePWA } from "vite-plugin-pwa"
import { defineConfig, loadEnv, type Connect, type ViteDevServer } from "vite"
import type { ServerResponse } from "http"
import { fileURLToPath } from "url"
import Anthropic from "@anthropic-ai/sdk"
import { runParse, runAssist, runProofread, runReadBookings, runReadStay, aiErrorToHttp, type AssistInput, type ParseInput } from "./api/_parseItineraryCore.ts"
import { searchFlights, lookupFlightNumber } from "./api/_flightsCore.ts"
import { searchImages } from "./api/_imagesCore.ts"
import { geocode, suggest, PROXIMITY_RE, WITHIN_RE, COUNTRY_RE } from "./api/_geocodeCore.ts"
import { currentWeather, dayForecast, validateWeatherQuery } from "./api/_weatherCore.ts"
import { searchPlaces } from "./api/_placesCore.ts"
import { resolveTarget, fetchImage } from "./api/_imageProxyCore.ts"
import { HttpError, errorToHttp } from "./api/_httpError.ts"
import { validateIata, validateDate, validateFlightNum, validateQuery } from "./api/_validate.ts"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "")

  return {
    plugins: [
      mobilePreviewPlugin(__dirname),
      react(),
      tailwindcss(),
      apiRoutesPlugin(env),
      VitePWA({
        registerType: "autoUpdate",
        injectRegister: "script-defer",
        includeAssets: ["favicon.svg"],
        manifest: {
          name: "Dalefy",
          short_name: "Dalefy",
          description: "Trip planning without the mess",
          theme_color: "#050505",
          background_color: "#050505",
          display: "standalone",
          start_url: "/",
          icons: [
            {
              src: "favicon.svg",
              sizes: "any",
              type: "image/svg+xml",
              purpose: "any maskable",
            },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          // Firebase OAuth helpers must reach the server, never the cached app shell.
          navigateFallbackDenylist: [/\.html$/, /^\/__(?:\/|$)/, /^\/api(?:\/|$)/, /^\/android(?:\/|$)/],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/api\.mapbox\.com\//,
              handler: "CacheFirst",
              options: {
                cacheName: "mapbox-tiles",
                expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 7 },
              },
            },
          ],
        },
      }),
    ],
    build: {
      modulePreload: {
        // HTML preloads can be fetched before a service worker takes control,
        // then discarded when module imports run under that worker. Keep
        // dynamic-import preloads; let entry modules load their own imports.
        resolveDependencies: (_url, dependencies, { hostType }) =>
          hostType === "html" ? [] : dependencies,
      },
      rollupOptions: {
        input: Object.fromEntries(["index", "about", "changelog", "support", "privacy", "terms", "delete-account", "mobile-preview", "itinerary-preview", "auth-callback"].map(name => [name, path.resolve(__dirname, `${name}.html`)])),
      },
    },
    define: { global: "globalThis", __DEV__: mode !== "production", "process.env.EXPO_PUBLIC_APP_URL": JSON.stringify(""), "process.env.EXPO_PUBLIC_MAPBOX_TOKEN": JSON.stringify("") },
    optimizeDeps: { entries: ["index.html", "src/**/*.{ts,tsx}"], include: ["react-native-reanimated", "react-native-worklets", "mapbox-gl", "react-map-gl/mapbox"], rolldownOptions: { plugins: [nativeWebResolution] } },
    resolve: {
      dedupe: ["react", "react-dom", "react-native-web", "react-native-reanimated", "react-native-worklets"],
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  }
})

function apiRoutesPlugin(env: Record<string, string>) {
  return {
    name: "api-routes",
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req: Connect.IncomingMessage, res: ServerResponse, next: Connect.NextFunction) => {
        const url = new URL(req.url!, `http://${req.headers.host}`)
        const p = url.pathname
        const send = (status: number, data: unknown) => {
          res.statusCode = status
          res.setHeader("Content-Type", "application/json")
          res.end(JSON.stringify(data))
        }
        try {
          if (p === "/api/trip" || p === "/api/send-itinerary" || p === "/api/send-invite" || p === "/api/auth-email" || p === "/api/notify-trip-update" || p === "/api/send-push" || p === "/api/my-trips" || p === "/api/edit-itinerary" || p === "/api/trip-chat" || p === "/api/my-photo" || p === "/api/report-media" || p === "/api/impersonate" || p === "/api/team-trips") {
            for (const key of ["ANTHROPIC_API_KEY", "VITE_FIREBASE_PROJECT_ID", "VITE_FIREBASE_API_KEY", "VITE_FIREBASE_STORAGE_BUCKET", "CRON_EMAIL", "CRON_PASSWORD", "RESEND_API_KEY", "RESEND_FROM_EMAIL", "VITE_APP_URL", "FIREBASE_SERVICE_ACCOUNT", "GCP_WIF_AUDIENCE", "GCP_SERVICE_ACCOUNT", "VERCEL_OIDC_TOKEN"]) {
              if (env[key]) process.env[key] = env[key]
            }
            let body = ""
            for await (const chunk of req) {
              body += chunk.toString()
              if (Buffer.byteLength(body) > 256 * 1024) { send(413, { error: "Request too large" }); return }
            }
            let parsed: unknown
            try { parsed = body ? JSON.parse(body) : undefined }
            catch { send(400, { error: "Invalid JSON" }); return }
            const { default: handler } = await server.ssrLoadModule(`${p}.ts`)
            const response = {
              setHeader: (name: string, value: string) => res.setHeader(name, value),
              status: (code: number) => { res.statusCode = code; return response },
              json: (data: unknown) => send(res.statusCode || 200, data),
            }
            await handler({ method: req.method, headers: req.headers, query: Object.fromEntries(url.searchParams), body: parsed }, response)
          } else if (p === "/api/parse-itinerary" || p === "/api/parse-itinerary-stream") {
            if (req.method !== "POST") { res.statusCode = 405; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ error: "Method not allowed" })); return }
            const apiKey = env.ANTHROPIC_API_KEY
            if (!apiKey) { res.statusCode = 500; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ error: "ANTHROPIC_API_KEY not configured" })); return }
            let body = ""
            await new Promise<void>((resolve) => { req.on("data", (c: Buffer) => { body += c.toString() }); req.on("end", resolve) })
            let parsed: AssistInput & ParseInput
            try { parsed = JSON.parse(body) } catch { res.statusCode = 400; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ error: "Invalid JSON body" })); return }
            const client = new Anthropic({ apiKey })
            res.setHeader("Content-Type", "application/json")

            if (url.searchParams.get("mode") === "assist") {
              const { type: evType, title, location, date: evDate, time: evTime, destination } = parsed
              if (!title && !location) { res.statusCode = 400; res.end(JSON.stringify({ error: "Provide at least a title or location" })); return }
              try {
                const result = await runAssist(client, { type: evType, title, location, date: evDate, time: evTime, destination })
                res.end(JSON.stringify(result))
              } catch (err) {
                console.error("assist-event error:", err)
                const mapped = aiErrorToHttp(err)
                res.statusCode = mapped.status; res.end(JSON.stringify({ error: mapped.error }))
              }
              return
            }

            if (url.searchParams.get("mode") === "stays") {
              try {
                res.end(JSON.stringify(await runReadStay(client, { pdf: parsed.pdf })))
              } catch (err) {
                console.error("read-stay error:", err)
                const mapped = aiErrorToHttp(err)
                res.statusCode = mapped.status; res.end(JSON.stringify({ error: mapped.error }))
              }
              return
            }

            if (url.searchParams.get("mode") === "proofread") {
              try {
                res.end(JSON.stringify(await runProofread(client, { text: (parsed as { text?: unknown }).text })))
              } catch (err) {
                console.error("proofread error:", err)
                const mapped = aiErrorToHttp(err)
                res.statusCode = mapped.status; res.end(JSON.stringify({ error: mapped.error }))
              }
              return
            }

            if (url.searchParams.get("mode") === "bookings") {
              try {
                res.end(JSON.stringify(await runReadBookings(client, { images: parsed.images })))
              } catch (err) {
                console.error("read-bookings error:", err)
                const mapped = aiErrorToHttp(err)
                res.statusCode = mapped.status; res.end(JSON.stringify({ error: mapped.error }))
              }
              return
            }

            const { text, images, pdf } = parsed
            if (!text && !pdf && (!images || !Array.isArray(images) || images.length === 0)) { res.statusCode = 400; res.end(JSON.stringify({ error: "Missing 'text', 'images', or 'pdf' in body" })); return }
            if (p === "/api/parse-itinerary-stream") {
              res.setHeader("Content-Type", "application/x-ndjson")
              const line = (data: unknown) => res.write(`${JSON.stringify(data)}\n`)
              try {
                const result = await runParse(client, { text, images, pdf }, partial => line({ type: "partial", partial }))
                line({ type: "done", result })
              } catch (err) {
                console.error("parse-itinerary error:", err)
                line({ type: "error", ...aiErrorToHttp(err) })
              }
              res.end()
              return
            }
            try {
              const result = await runParse(client, { text, images, pdf })
              res.end(JSON.stringify(result))
            } catch (err) {
              console.error("parse-itinerary error:", err)
              const mapped = aiErrorToHttp(err)
              res.statusCode = mapped.status; res.end(JSON.stringify({ error: mapped.error }))
            }
          } else if (p === "/api/flights") {
            const from = url.searchParams.get("from") ?? ""
            const to = url.searchParams.get("to") ?? ""
            const date = url.searchParams.get("date") ?? ""
            const err = validateIata(from, "from") || validateIata(to, "to") || validateDate(date, "date")
            if (err) { send(400, { error: err }); return }
            const key = env.RAPIDAPI_KEY
            if (!key) { send(500, { error: "Server configuration error" }); return }
            try {
              send(200, await searchFlights(from, to, date, key))
            } catch (e) {
              const m = errorToHttp(e, "Failed to fetch from AeroDataBox")
              send(m.status, { error: m.error })
            }
          } else if (p === "/api/flight-number") {
            const number = url.searchParams.get("number") ?? ""
            const date = url.searchParams.get("date") ?? ""
            const err = validateFlightNum(number) || validateDate(date, "date")
            if (err) { send(400, { error: err }); return }
            const key = env.RAPIDAPI_KEY
            if (!key) { send(500, { error: "Server configuration error" }); return }
            try {
              send(200, await lookupFlightNumber(number, date, key, url.searchParams.get("backup") === "1" ? env.OAG_SUBSCRIPTION_KEY : undefined))
            } catch (e) {
              const m = errorToHttp(e, "Failed to fetch from AeroDataBox")
              send(m.status, { error: m.error })
            }
          } else if (p === "/api/places") {
            const type = url.searchParams.get("type") ?? ""
            const q = url.searchParams.get("q") ?? ""
            const check_in = url.searchParams.get("check_in") ?? ""
            const check_out = url.searchParams.get("check_out") ?? ""
            if (!type || !["activities", "dining", "hotels"].includes(type)) { send(400, { error: "type must be activities, dining, or hotels" }); return }
            const err = validateQuery(q)
              || (type === "hotels" ? validateDate(check_in, "check_in") || validateDate(check_out, "check_out") : null)
            if (err) { send(400, { error: err }); return }
            const key = env.GOOGLE_API_KEY
            if (!key) { send(500, { error: "Server configuration error" }); return }
            try {
              send(200, await searchPlaces(type, q, check_in, check_out, key))
            } catch (e) {
              const m = errorToHttp(e, `Failed to fetch ${type}`)
              send(m.status, { error: m.error })
            }
          } else if (p === "/api/images") {
            const q = url.searchParams.get("q") ?? ""
            const page = url.searchParams.get("page") ?? "1"
            const perPage = url.searchParams.get("per_page") ?? "9"
            const source = url.searchParams.get("source") ?? ""
            const err = validateQuery(q)
            if (err) { send(400, { error: err }); return }
            send(200, await searchImages(
              { q, page, perPage, source },
              { serpapi: env.SERPAPI_KEY, serper: env.SERPER_API_KEY, unsplash: env.UNSPLASH_ACCESS_KEY, pexels: env.PEXELS_API_KEY },
            ))
          } else if (p === "/api/image-proxy") {
            const photo = url.searchParams.get("photo") ?? ""
            const imageUrl = url.searchParams.get("url") ?? ""
            try {
              const { target } = resolveTarget(imageUrl || undefined, photo || undefined, env.GOOGLE_API_KEY)
              const { contentType, buffer } = await fetchImage(target)
              res.setHeader("Content-Type", contentType)
              res.setHeader("Cache-Control", "public, max-age=86400")
              res.end(buffer)
            } catch (e) {
              if (e instanceof HttpError) {
                if (e.message) send(e.status, { error: e.message })
                else { res.statusCode = e.status; res.end() }
              } else {
                send(502, { error: "Failed to fetch image" })
              }
            }
          } else if (p === "/api/geocode") {
            const q = url.searchParams.get("q") ?? ""
            const proximity = url.searchParams.get("proximity") ?? ""
            const mode = url.searchParams.get("mode") ?? ""
            if (!q) { send(400, { error: "Missing param: q" }); return }
            if (proximity && !PROXIMITY_RE.test(proximity)) { send(400, { error: "Invalid proximity — expected lng,lat" }); return }
            const country = url.searchParams.get("country") ?? ""
            const within = url.searchParams.get("within") ?? ""
            if (country && !COUNTRY_RE.test(country)) { send(400, { error: "Invalid country" }); return }
            if (within && !WITHIN_RE.test(within)) { send(400, { error: "Invalid within" }); return }
            const token = env.MAPBOX_TOKEN
            if (!token) { send(500, { error: "MAPBOX_TOKEN not configured" }); return }
            try {
              send(200, mode === "suggest" ? await suggest(q, proximity, token) : await geocode(q, proximity, token, { country: country || undefined, within: within || undefined }))
            } catch (e) {
              const m = errorToHttp(e, "Failed to geocode")
              send(m.status, { error: m.error })
            }
          } else if (p === "/api/weather") {
            const lat = url.searchParams.get("lat") ?? ""
            const lng = url.searchParams.get("lng") ?? ""
            const date = url.searchParams.get("date") ?? ""
            const err = validateWeatherQuery(lat, lng, date)
            if (err) { send(400, { error: err }); return }
            const key = env.OPENWEATHER_KEY
            if (!key) { send(500, { error: "OPENWEATHER_KEY not configured" }); return }
            try {
              send(200, date
                ? { forecast: await dayForecast(Number(lat), Number(lng), date, key) }
                : { weather: await currentWeather(Number(lat), Number(lng), key) })
            } catch (e) {
              const m = errorToHttp(e, "Failed to fetch weather")
              send(m.status, { error: m.error })
            }
          } else {
            return next()
          }
        } catch (err) {
          if (!res.headersSent) {
            res.statusCode = 500; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ error: (err as { message?: string }).message }))
          }
        }
      })
    },
  }
}
