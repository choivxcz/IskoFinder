import type { MetadataRoute } from "next";

const SITE = "https://iskofinder.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/register", "/login", "/terms", "/privacy"].map((p) => ({ url: SITE + p }));
}
