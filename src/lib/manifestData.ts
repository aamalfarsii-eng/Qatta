// بيانات ملف التثبيت (PWA) باللغتين. العربي هو الافتراضي في /manifest.webmanifest،
// والإنجليزي في /manifest-en.webmanifest ويُربط بدل العربي لمن اختار English.

type Icon = { src: string; sizes: string; type: string; purpose: "any" | "maskable" };

export type AppManifest = {
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  scope: string;
  display: "standalone";
  orientation: "portrait";
  dir: "rtl" | "ltr";
  lang: "ar" | "en";
  background_color: string;
  theme_color: string;
  icons: Icon[];
  related_applications: { platform: string; url: string }[];
};

const ICONS: Icon[] = [
  { src: "/icon-192.png?v=5", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icon-512.png?v=5", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/icon-512.png?v=5", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

export const MANIFEST_EN_PATH = "/manifest-en.webmanifest";

const BASE = {
  start_url: "/",
  scope: "/",
  display: "standalone" as const,
  orientation: "portrait" as const,
  background_color: "#0b0d12",
  theme_color: "#0b0d12",
  icons: ICONS,
  // يتيح للصفحة أن تعرف أن حسبة مثبتة على الجوال (getInstalledRelatedApps)، فعندها يعرض التطبيق المثبت الإشعارات لا كروم
  related_applications: ["https://gethisba.com", "https://qatta.allinlingo.com"].flatMap((site) => ["/manifest.webmanifest", MANIFEST_EN_PATH].map((p) => ({ platform: "webapp", url: site + p }))),
};

export function appManifest(lang: "ar" | "en"): AppManifest {
  if (lang === "en") {
    return {
      ...BASE,
      name: "Hasba — trip, event and group budgets",
      short_name: "Hasba",
      description: "Budgets for trips and occasions, and group splits with the fewest transfers.",
      dir: "ltr",
      lang: "en",
    };
  }
  return {
    ...BASE,
    name: "حسبة — ميزانية السفرات والقطة",
    short_name: "حسبة",
    description: "ميزانية السفرات والمناسبات، والقطة بأقل عدد تحويلات.",
    dir: "rtl",
    lang: "ar",
  };
}
