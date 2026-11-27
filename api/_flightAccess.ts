/**
 * Who may spend flight lookups. They cost money, so a signed-in request gets the normal limit and an
 * anonymous one a tight limit. Phones on older versions don't send a token yet, so anonymous requests
 * stay allowed until FLIGHT_LOOKUP_REQUIRE_SIGN_IN is "true"; set it once phones have updated.
 */
import { verifyFirebaseToken } from "./_verifyToken.js";
import { rateLimit, type ApiRequest, type ApiResponse } from "./_rateLimit.js";

const SIGNED_IN_PER_MINUTE = 40;
const ANONYMOUS_PER_MINUTE = 10;

/** Returns whether the caller is signed in, or null when a response has already been sent */
export async function allowFlightLookup(req: ApiRequest, res: ApiResponse, bucket: string): Promise<{ signedIn: boolean } | null> {
  const auth = req.headers.authorization;
  const token = typeof auth === "string" ? auth.replace(/^Bearer\s+/i, "") : "";
  const signedIn = !!token && !!(await verifyFirebaseToken(token, { allowImpersonation: true }).catch(() => null));
  if (!signedIn && process.env.FLIGHT_LOOKUP_REQUIRE_SIGN_IN === "true") {
    res.status(401).json({ error: "Sign in to look up flights" });
    return null;
  }
  const allowed = signedIn
    ? rateLimit(req, res, { bucket, limit: SIGNED_IN_PER_MINUTE, windowMs: 60_000 })
    : rateLimit(req, res, { bucket: `${bucket}-anonymous`, limit: ANONYMOUS_PER_MINUTE, windowMs: 60_000 });
  return allowed ? { signedIn } : null;
}

const CACHE_MAX = 500;
const cache = new Map<string, { at: number; value: unknown }>();

/** Around a flight's day gates and delays move, so an answer is shared for 10 minutes; on other days nothing moves by the hour */
export function lookupTtl(date: string, now = Date.now()): number {
  const day = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(day) && Math.abs(day - now) <= 2 * 864e5 ? 10 * 60_000 : 6 * 3600_000;
}

/**
 * The CDN doesn't share responses to requests carrying a token, so signed-in phones share lookups here
 * instead: a group watching one flight costs one lookup every ten minutes, not one per phone.
 * Empty answers aren't kept, since one can mean the allowance ran out rather than no such flight. Backup answers
 * aren't kept either, so the main source is asked again the moment its allowance is back.
 */
export async function sharedLookup<T extends { flights?: unknown[]; source?: string }>(key: string, lookup: () => Promise<T>, ttl: number, now = Date.now()): Promise<T> {
  const hit = cache.get(key);
  if (hit && now - hit.at < ttl) return hit.value as T;
  const value = await lookup();
  if (value.flights?.length && value.source !== "backup") {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: now, value });
  }
  return value;
}

/** Anonymous answers can sit on the CDN; a signed-in one stays with the caller */
export const lookupCacheControl = (signedIn: boolean) => (signedIn ? "private, max-age=60" : "public, max-age=60, s-maxage=120");
