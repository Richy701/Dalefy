/**
 * Shared core for destination image search: SerpAPI → Serper → Unsplash → Pexels
 * fallback chain. Imported by BOTH api/images.ts (Vercel) and vite.config.ts
 * (local dev) so response shapes can never drift.
 */

export interface ImageSearchParams {
  q: string;
  page: string;
  perPage: string;
  source: string;
}

export interface ImageKeys {
  serpapi?: string;
  serper?: string;
  unsplash?: string;
  pexels?: string;
}

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

/** The subsets of each image provider's response this module reads. */
interface SerpApiResponse { images_results?: { original?: string; original_width?: number }[] }

/** Hosts whose "original" URL is a web page (or a tracking endpoint) rather than an image file. */
const NON_IMAGE_HOSTS = new Set(["lookaside.instagram.com", "lookaside.fbsbx.com"]);
const MIN_WIDTH = 600;

/** Google Images returns originals that are not usable as pictures: HTML pages, tiny thumbnails, non-HTTPS. */
function isUsableOriginal(r: { original?: string; original_width?: number }): r is { original: string } {
  const u = r.original;
  if (!u || !u.startsWith("https://")) return false;
  if (r.original_width !== undefined && r.original_width < MIN_WIDTH) return false;
  try { return !NON_IMAGE_HOSTS.has(new URL(u).hostname); } catch { return false; }
}
interface SerperResponse { images?: { imageUrl?: string; imageWidth?: number }[] }
interface UnsplashResponse { results?: { urls?: { regular?: string } }[] }
interface PexelsResponse { photos?: { src?: { landscape?: string; large?: string } }[] }

export async function searchImages(
  { q, page, perPage, source }: ImageSearchParams,
  keys: ImageKeys,
): Promise<{ urls: string[]; source: string | null }> {
  const tryGoogle = async () => {
    if (!keys.serpapi) return null;
    try {
      const per = parseInt(perPage);
      const start = (parseInt(page) - 1) * per;
      // Google Images pages are 100 results each (ijn); pick the requested window inside that page.
      const offset = start % 100;
      const params = new URLSearchParams({ engine: "google_images", q, num: perPage, ijn: String(Math.floor(start / 100)), api_key: keys.serpapi });
      const resp = await fetchWithTimeout(`https://serpapi.com/search.json?${params}`);
      if (resp.ok) {
        const data = await resp.json() as SerpApiResponse;
        const urls = (data.images_results ?? []).filter(isUsableOriginal).slice(offset, offset + per).map(i => i.original);
        if (urls.length) return { urls, source: "google" };
      }
    } catch { /* fall through to the next provider */ }
    return null;
  };

  // Google Images through Serper, for when SerpAPI's monthly searches run out. Reported as "google" like SerpAPI.
  const trySerper = async () => {
    if (!keys.serper) return null;
    try {
      const resp = await fetchWithTimeout("https://google.serper.dev/images", {
        method: "POST",
        headers: { "X-API-KEY": keys.serper, "Content-Type": "application/json" },
        body: JSON.stringify({ q, num: parseInt(perPage), page: parseInt(page) }),
      });
      if (resp.ok) {
        const data = await resp.json() as SerperResponse;
        const urls = (data.images ?? [])
          .filter(i => isUsableOriginal({ original: i.imageUrl, original_width: i.imageWidth }))
          .map(i => i.imageUrl as string);
        if (urls.length) return { urls, source: "google" };
      }
    } catch { /* fall through to the next provider */ }
    return null;
  };

  const tryUnsplash = async () => {
    if (!keys.unsplash) return null;
    try {
      const params = new URLSearchParams({ query: q, per_page: perPage, page, orientation: "landscape", client_id: keys.unsplash });
      const resp = await fetchWithTimeout(`https://api.unsplash.com/search/photos?${params}`);
      if (resp.ok) {
        const data = await resp.json() as UnsplashResponse;
        const urls = (data.results ?? []).map(r => r.urls?.regular).filter((u): u is string => !!u);
        if (urls.length) return { urls, source: "unsplash" };
      }
    } catch { /* fall through to the next provider */ }
    return null;
  };

  const tryPexels = async () => {
    if (!keys.pexels) return null;
    try {
      const params = new URLSearchParams({ query: q, per_page: perPage, page, orientation: "landscape" });
      const resp = await fetchWithTimeout(`https://api.pexels.com/v1/search?${params}`, { headers: { Authorization: keys.pexels } });
      if (resp.ok) {
        const data = await resp.json() as PexelsResponse;
        const urls = (data.photos ?? []).map(p => p.src?.landscape || p.src?.large).filter((u): u is string => !!u);
        if (urls.length) return { urls, source: "pexels" };
      }
    } catch { /* fall through to the next provider */ }
    return null;
  };

  let result: { urls: string[]; source: string | null } | null = null;
  if (source === "google") result = (await tryGoogle()) ?? (await trySerper());
  else if (source === "unsplash") result = await tryUnsplash();
  else if (source === "pexels") result = await tryPexels();
  else result = (await tryGoogle()) ?? (await trySerper()) ?? (await tryUnsplash()) ?? (await tryPexels());

  return result ?? { urls: [], source: null };
}
