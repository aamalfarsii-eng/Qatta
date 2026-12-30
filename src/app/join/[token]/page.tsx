// صفحة الانضمام من رابط القروب: اسم ورقم فقط، بدون تسجيل دخول
import type { Metadata } from "next";
import { JoinView } from "@/components/join/JoinView";

export const metadata: Metadata = {
  title: "دعوة انضمام — حسبة",
  description: "اكتب اسمك ورقمك لتنضم إلى الحدث.",
  robots: { index: false, follow: false },
};

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <JoinView token={token} />;
}
