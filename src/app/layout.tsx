import type { Metadata, Viewport } from "next";
import "@fontsource-variable/readex-pro";
import "@fontsource-variable/reem-kufi";
import { Aref_Ruqaa, Marhey } from "next/font/google";
import "./globals.css";
import { THEME_BOOT } from "@/lib/theme";

// خط يدوي: العناوين برقعة (خط اليد اليومي)، والنص بخط يدوي مقروء. الأرقام تبقى بـ Readex Pro للوضوح
const ruqaa = Aref_Ruqaa({ subsets: ["arabic"], weight: ["400", "700"], display: "swap", variable: "--font-ruqaa" });
const hand = Marhey({ subsets: ["arabic"], display: "swap", variable: "--font-hand" });

const metadataBase = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://qatta.allinlingo.com");

// عند تفعيل رمز الوصول نستخدم بيانات محايدة حتى لا تكشف صفحة القفل اسم التطبيق
export function generateMetadata(): Metadata {
  if (process.env.APP_ACCESS_CODE?.trim()) {
    return { title: "صفحة خاصة", metadataBase, robots: { index: false, follow: false, nocache: true } };
  }
  return {
    title: "حسبة — ميزانية الرحلات والمناسبات والقطة",
    description: "خطط ميزانية سفرتك أو مناسبتك، قارن المخطط بالفعلي، وقسّم القطة بين المشاركين بأقل عدد من التحويلات.",
    applicationName: "حسبة",
    metadataBase,
    openGraph: { locale: "ar_SA", type: "website", siteName: "حسبة" },
    robots: { index: false, follow: false },
    icons: { icon: "/icon-192.png?v=5", apple: "/apple-icon.png?v=5" },
    appleWebApp: { capable: true, title: "حسبة", statusBarStyle: "black-translucent" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#112e52",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning className={`${ruqaa.variable} ${hand.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
