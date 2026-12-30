import type { MetadataRoute } from "next";
import { siteIndexable } from "@/lib/seo";

const site = process.env.NEXT_PUBLIC_SITE_URL || "https://qatta.allinlingo.com";

// مغلق بالكامل ما لم يفعّل المالك SITE_INDEXABLE=1، وروابط المشاركة لا تُفهرس أبدًا
export default function robots(): MetadataRoute.Robots {
  if (!siteIndexable()) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: ["/", "/privacy", "/terms"], disallow: ["/share/", "/join/", "/api/", "/unlock", "/admin"] }],
    sitemap: `${site}/sitemap.xml`,
  };
}
