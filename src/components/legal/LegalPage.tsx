import type { ReactNode } from "react";

/** إطار موحد لصفحات الخصوصية والشروط: نص مقروء على الجوال ورابط عودة واضح */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-2xl px-5 pb-16 pt-10 text-ink-900">
      <a href="/" className="press inline-flex min-h-11 items-center rounded-full bg-sand-100 px-4 text-sm font-semibold text-teal-900">
        العودة إلى حسبة
      </a>
      <h1 className="font-display mt-6 text-3xl font-bold text-teal-900">{title}</h1>
      <p className="mt-1 text-xs text-ink-500">{"آخر تحديث: " + updated}</p>
      <p className="en-only mt-2 text-xs text-ink-500">هذه الترجمة للتسهيل، والنص العربي هو المعتمد عند أي اختلاف.</p>
      <div className="legal mt-6 space-y-5 text-[15px] leading-8 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-teal-900 [&_li]:ms-5 [&_li]:list-disc">
        {children}
      </div>
      <p className="mt-10 text-sm text-ink-500">
        <a href="/privacy" className="underline">سياسة الخصوصية</a> · <a href="/terms" className="underline">شروط الاستخدام</a>
      </p>
    </main>
  );
}
