import type { Metadata, Viewport } from "next";
import "./globals.css";

// بيانات وصفية محايدة: صفحة القفل لا تكشف اسم التطبيق أو وصفه لأي زائر
export const metadata: Metadata = {
  title: "صفحة خاصة",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://qatta.allinlingo.com"),
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0c3a37",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
