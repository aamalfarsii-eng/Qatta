import { notFound } from "next/navigation";

// أداة فحص للمعاينة فقط: تعرض التطبيق بعروض الجوال الضيقة (320 و390) جنب بعض، لأن متصفح الفحص ما يصغر لهذي العروض.
// لا تُبنى في الإنتاج: ترجع «غير موجود».
export const dynamic = "force-dynamic";

export default async function QaFrames({ searchParams }: { searchParams: Promise<{ w?: string; p?: string; h?: string }> }) {
  if (process.env.VERCEL_ENV === "production" || (!process.env.VERCEL_ENV && process.env.NODE_ENV === "production" && !process.env.QA_FRAMES)) notFound();
  const q = await searchParams;
  const widths = (q.w ?? "320,390").split(",").map(Number).filter((n) => n >= 280 && n <= 1400).slice(0, 4);
  const path = q.p && q.p.startsWith("/") && !q.p.startsWith("//") ? q.p : "/";
  const height = Math.min(Math.max(Number(q.h) || 860, 400), 2000);
  return (
    <div dir="ltr" style={{ display: "flex", gap: 16, padding: 12, alignItems: "flex-start", background: "#444", minHeight: "100vh" }}>
      {widths.map((w) => (
        <iframe key={w} title={`w${w}`} src={path} width={w} height={height} style={{ border: "1px solid #999", background: "#fff", flex: "none" }} />
      ))}
    </div>
  );
}
