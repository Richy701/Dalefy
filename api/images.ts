import { validateQuery } from "./_validate.js";
import { rateLimit, type ApiRequest, type ApiResponse } from "./_rateLimit.js";
import { searchImages } from "./_imagesCore.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (!rateLimit(req, res, { bucket: "images", limit: 60, windowMs: 60_000 })) return;

  const { q, page = "1", per_page = "9", source = "" } = req.query as Record<string, string>;

  const err = validateQuery(q);
  if (err) return res.status(400).json({ error: err });

  const payload = await searchImages(
    { q, page, perPage: per_page, source },
    {
      serpapi: process.env.SERPAPI_KEY,
      serper: process.env.SERPER_API_KEY,
      unsplash: process.env.UNSPLASH_ACCESS_KEY,
      pexels: process.env.PEXELS_API_KEY,
    },
  );
  // Only Google answers are worth pinning at the CDN; a fallback (or empty) result must not stick for an hour.
  res.setHeader("Cache-Control", payload.source === "google" ? "public, max-age=600, s-maxage=3600" : "public, max-age=60, s-maxage=60");
  res.json(payload);
}
