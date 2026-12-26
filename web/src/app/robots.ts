import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin", "/dashboard", "/my", "/settings", "/onboarding"] },
    sitemap: "https://iskofinder.vercel.app/sitemap.xml",
  };
}
