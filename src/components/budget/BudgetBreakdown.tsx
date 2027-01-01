"use client";

// أين تذهب الميزانية؟ كل المبلغ موزّع على أجزاء مجموعها هو الإجمالي نفسه

import type { EventBundle } from "@/types/budget";
import { useState } from "react";
import { availableParts, budgetParts } from "@/lib/accounting";
import { formatMoney } from "@/lib/format";
import { Card, cx } from "../ui";

export function BudgetBreakdown({ bundle }: { bundle: EventBundle }) {
  const [include, setInclude] = useState(false);
  const p = budgetParts(bundle);
  if (p.total <= 0) return null;
  const cur = bundle.event.baseCurrency;
  const view = availableParts(p, cur, include);
  const fmt = (n: number) => formatMoney(n, cur);
  const rows: { label: string; hint: string; value: number; bar: string }[] = [
    { label: "مدفوع", hint: "خرج فعلًا", value: p.paid, bar: "bg-teal-700" },
    { label: "محجوز لم يُدفع", hint: "التزام مؤكد باقي عليك", value: p.booked, bar: "bg-saffron-500" },
    { label: "مخطط لم يُدفع", hint: "بنود كتبتها ولم تلتزم بها", value: p.planned, bar: "bg-teal-600/40" },
    { label: "متاح لبنود جديدة", hint: include && p.rest > 0 ? "يشمل الوفر في هذه المعاينة" : "لم يُخصص لشيء بعد", value: view.available, bar: "bg-save-600" },
    { label: "وفّرته", hint: "دفعت أقل من المخطط", value: view.held, bar: "bg-save-600/50" },
    { label: "احتياطي للطوارئ", hint: `${bundle.event.contingencyPercent}% فوق الميزانية`, value: p.reserve, bar: "bg-ink-500/40" },
  ].filter((r) => r.value > 0 || (r.label === "مدفوع" && r.value < 0));
  const over = Math.max(0, -p.rest);
  const size = rows.reduce((s, r) => s + Math.max(0, r.value), 0) || 1;
  return (
    <Card className="p-0">
      <details>
        <summary className="flex min-h-12 cursor-pointer flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-4 py-3">
          <span className="font-semibold text-ink-900">أين تذهب الميزانية؟</span>
          <span className="text-sm text-ink-700">
            {over > 0 ? <>تجاوزت المخطط <b className="num text-over-600">{fmt(over)}</b></> : <>المتاح لبنود جديدة <b className="num text-lg text-teal-800">{fmt(view.available)}</b></>}
          </span>
        </summary>
        <div className="space-y-3 px-4 pb-4">
          <p className="flex flex-wrap justify-between gap-2 font-semibold">
            <span>الرصيد غير المصروف</span><b className="num">{fmt(view.unspent)}</b>
          </p>
          <p className="text-sm leading-relaxed text-ink-700">الرصيد يساوي الميزانية مع الاحتياطي ناقص المدفوع. نستبعد من المتاح الاحتياطي والبنود غير المدفوعة ونفصل الوفر.</p>
          {p.rest > 0 && bundle.event.budgetMode === "top_down" && (
            <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl bg-sand-50 p-3 text-sm">
              <input type="checkbox" className="size-5 shrink-0 accent-teal-700" checked={include} onChange={e => setInclude(e.target.checked)} />
              <span>احتساب الوفر ضمن المتاح <b className="num">{fmt(p.rest)}</b>
                <small className="block text-xs text-ink-700">معاينة فقط، لا تغيّر الخطة أو التوزيع التلقائي.</small></span>
            </label>
          )}
          <div aria-hidden className="flex h-2.5 overflow-hidden rounded-full bg-sand-100">
            {rows.map((r) => <span key={r.label} className={r.bar} style={{ width: `${(Math.max(0, r.value) / size) * 100}%` }} />)}
          </div>
          <dl className="divide-y divide-sand-100">
            {rows.map((r) => (
              <div key={r.label} className="flex items-center gap-2.5 py-2">
                <span aria-hidden className={cx("size-2.5 shrink-0 rounded-sm", r.bar)} />
                <dt className="min-w-0 flex-1 text-sm font-semibold text-ink-900">{r.label}<span className="block text-xs font-normal text-ink-500">{r.hint}</span></dt>
                <dd className="num shrink-0 text-sm font-bold text-ink-900">{fmt(r.value)}</dd>
              </div>
            ))}
            {over > 0 && (
              <div className="flex items-center gap-2.5 py-2">
                <dt className="min-w-0 flex-1 text-sm font-semibold text-over-600">زيادة عن الميزانية<span className="block text-xs font-normal">{p.reserve >= over ? "يغطيها الاحتياطي" : "أكبر من الاحتياطي"}</span></dt>
                <dd className="num shrink-0 text-sm font-bold text-over-600">−{fmt(over)}</dd>
              </div>
            )}
            <div className="flex items-baseline justify-between gap-3 py-2">
              <dt className="text-sm font-bold text-teal-900">{p.reserve > 0 ? "الميزانية مع الاحتياطي" : "الميزانية"}</dt>
              <dd className="num text-sm font-bold text-teal-900">{fmt(p.total)}</dd>
            </div>
          </dl>
        </div>
      </details>
    </Card>
  );
}
