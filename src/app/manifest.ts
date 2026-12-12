import type { MetadataRoute } from "next";

// يجعل التطبيق قابلاً للتثبيت على الشاشة الرئيسية (PWA) بأيقونة ويفتح بملء الشاشة
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "حسبة — ميزانية السفرات والقطة",
    short_name: "حسبة",
    description: "ميزانية السفرات والمناسبات، والقطة بأقل عدد تحويلات.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    dir: "rtl",
    lang: "ar",
    background_color: "#43247a",
    theme_color: "#43247a",
    icons: [
      { src: "/icon-192.png?v=3", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png?v=3", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png?v=3", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
