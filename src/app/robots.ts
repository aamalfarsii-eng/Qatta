import type { MetadataRoute } from "next";

// التطبيق خاص: نمنع محركات البحث من الفهرسة بالكامل
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
