import type { MetadataRoute } from "next";
import { PUBLIC_PAGES, siteIndexable } from "@/lib/seo";

const site = process.env.NEXT_PUBLIC_SITE_URL || "https://qatta.allinlingo.com";

export default function sitemap(): MetadataRoute.Sitemap {
  if (!siteIndexable()) return [];
  return PUBLIC_PAGES.map((p) => ({ url: `${site}${p === "/" ? "" : p}`, changeFrequency: "monthly", priority: p === "/" ? 1 : 0.3 }));
}
