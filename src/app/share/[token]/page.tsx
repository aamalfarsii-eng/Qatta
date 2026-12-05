// صفحة المشاركة العامة: تفتح في أي متصفح بدون تسجيل دخول أو تحميل التطبيق
// مثال: qatta.allinlingo.com/share/xxxx

import type { Metadata } from "next";
import { SharedEventView } from "@/components/share/SharedEventView";

export const metadata: Metadata = {
  title: "ملخص الميزانية والقطة — حسبة",
  description: "ملخص الميزانية (المخطط مقابل الفعلي) والبنود وتسوية القطة.",
  robots: { index: false, follow: false },
};

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SharedEventView token={token} />;
}
