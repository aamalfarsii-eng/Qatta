import type { Metadata, Viewport } from "next";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "./globals.css";
import "./identity.css";
import "./hisba-2027.css";
import "./glass-skin.css";
import { siteIndexable } from "@/lib/seo";
import { THEME_BOOT } from "@/lib/theme";
import { GalleryWall } from "@/components/art/GalleryWall";
import { NativeContactPicker } from "@/components/participants/NativeContactPicker";
import { IosContactAdd } from "@/components/participants/IosContactAdd";
import { BiometricLock } from "@/components/auth/BiometricLock";
import { NativeBridge } from "@/components/native/NativeBridge";
import { IntroTour } from "@/components/native/IntroTour";
import { QuickSplit } from "@/components/native/QuickSplit";
import { QrScanner } from "@/components/native/QrScanner";
import { BIO_BOOT } from "@/lib/biometric";
import { DialogHost } from "@/components/DialogHost";
import { ReportHost } from "@/components/ReportHost";
import { FreshVersion } from "@/components/FreshVersion";
import { Interactions } from "@/components/motion";
import { LiveTranslate } from "@/components/LiveTranslate";
import { LANG_BOOT } from "@/lib/i18n";
import { ENTRY_BOOT } from "@/lib/boot";
import { MOVED_BOOT } from "@/lib/moved";
import { MovedNotice } from "@/components/MovedNotice";

// خط واحد: IBM Plex Sans Arabic للعناوين والنص والأرقام

const metadataBase = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://gethisba.com");

// عند تفعيل رمز الوصول نستخدم بيانات محايدة حتى لا تكشف صفحة القفل اسم التطبيق
export function generateMetadata(): Metadata {
  if (process.env.APP_ACCESS_CODE?.trim()) {
    return { title: "صفحة خاصة", metadataBase, robots: { index: false, follow: false, nocache: true } };
  }
  return {
    title: "حِسبة — كل حساباتك، في حِسبة واحدة",
    description: "نظّم مصروفك، قسّم تكاليف رحلاتك، تابع مشاريعك، واحفظ فواتيرك في مكان واحد.",
    applicationName: "حسبة",
    metadataBase,
    alternates: { canonical: "/" },
    openGraph: {
      locale: "ar_SA",
      type: "website",
      siteName: "حسبة",
      title: "حِسبة — كل حساباتك، في حِسبة واحدة",
      description: "نظّم مصروفك، قسّم تكاليف رحلاتك، تابع مشاريعك، واحفظ فواتيرك في مكان واحد.",
      images: [{ url: "/icon-512.png?v=7", width: 512, height: 512, alt: "حسبة" }],
    },
    twitter: { card: "summary", title: "حسبة", images: ["/icon-512.png?v=7"] },
    robots: siteIndexable() ? { index: true, follow: true } : { index: false, follow: false },
    icons: { icon: "/icon-192.png?v=7", apple: "/apple-icon.png?v=7" },
    appleWebApp: { capable: true, title: "حسبة", statusBarStyle: "black-translucent" },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // الكيبورد في أندرويد يصغّر الصفحة نفسها، فالنوافذ والأزرار تبقى فوقه
  interactiveWidget: "resizes-content",
  themeColor: "#17213d",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" data-glass="" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOVED_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('qatta-hide-amounts')==='1')document.documentElement.setAttribute('data-hide-amounts','')}catch(e){}" }} />
        {/* معاينة الزجاجي: ?glass=0 يرجع الشكل الحالي للمقارنة */}
        <script dangerouslySetInnerHTML={{ __html: "try{var q=new URLSearchParams(location.search).get('glass');if(q)sessionStorage.setItem('glass',q);if(sessionStorage.getItem('glass')==='0')document.documentElement.removeAttribute('data-glass')}catch(e){}" }} />
        <script dangerouslySetInnerHTML={{ __html: LANG_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: ENTRY_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: BIO_BOOT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <GalleryWall />
        {children}
        <IosContactAdd />
        <NativeContactPicker />
        <DialogHost />
        <ReportHost />
        <Interactions />
        <FreshVersion />
        <LiveTranslate />
        <BiometricLock />
        <MovedNotice />
        <NativeBridge />
        <IntroTour />
        <QuickSplit />
        <QrScanner />
      </body>
    </html>
  );
}
