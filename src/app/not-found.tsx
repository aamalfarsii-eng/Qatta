import { Mascot } from "@/components/art/Mascot";

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-6 text-center">
      <div>
        <div className="mx-auto w-48 max-w-full">
          <Mascot mood="think" size={170} className="mx-auto" />
        </div>
        <h1 className="title-md mt-2 text-teal-900">الصفحة غير موجودة</h1>
        <p className="lede mt-1 text-ink-500">ربما تغيّر الرابط أو كُتب بشكل غير صحيح.</p>
        <a href="/" className="btn-primary press mt-6 inline-flex min-h-12 items-center justify-center rounded-[14px] px-6 font-semibold">
          العودة للرئيسية
        </a>
      </div>
    </main>
  );
}
