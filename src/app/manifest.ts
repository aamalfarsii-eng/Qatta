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
    background_color: "#112e52",
    theme_color: "#112e52",
    icons: [
      { src: "/icon-192.png?v=4", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png?v=4", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png?v=4", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
