"use client";

// أين تذهب الميزانية؟ كل المبلغ موزّع على أجزاء مجموعها هو الإجمالي نفسه

import type { EventBundle } from "@/types/budget";
import { budgetParts } from "@/lib/accounting";
import { formatMoney } from "@/lib/format";
import { Card, cx } from "../ui";

export function BudgetBreakdown({ bundle }: { bundle: EventBundle }) {
  const p = budgetParts(bundle);
  if (p.total <= 0) return null;
  const cur = bundle.event.baseCurrency;
  const fmt = (n: number) => formatMoney(n, cur);
  const rows: { label: string; hint: string; value: number; bar: string }[] = [
    { label: "مدفوع", hint: "خرج فعلًا", value: p.paid, bar: "bg-teal-700" },
    { label: "محجوز لم يُدفع", hint: "التزام مؤكد باقي عليك", value: p.booked, bar: "bg-saffron-500" },
    { label: "مخطط لم يُدفع", hint: "بنود كتبتها ولم تلتزم بها", value: p.planned, bar: "bg-teal-600/40" },
    { label: "متاح لبنود جديدة", hint: "لم يُخصص لشيء بعد", value: p.free, bar: "bg-save-600" },
    { label: "وفّرته", hint: "دفعت أقل من المخطط", value: Math.max(0, p.rest), bar: "bg-save-600/50" },
    { label: "احتياطي للطوارئ", hint: `${bundle.event.contingencyPercent}% فوق الميزانية`, value: p.reserve, bar: "bg-ink-500/40" },
  ].filter((r) => r.value > 0.004);
  const over = Math.max(0, -p.rest);
  const size = rows.reduce((s, r) => s + r.value, 0);
  return (
    <Card className="p-0">
      <details>
        <summary className="flex min-h-12 cursor-pointer flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-4 py-3">
          <span className="font-semibold text-ink-900">أين تذهب الميزانية؟</span>
          <span className="text-xs text-ink-500">
            {over > 0 ? <>تجاوزت المخطط <b className="num text-over-600">{fmt(over)}</b></> : <>المتاح لبنود جديدة <b className="num text-ink-900">{fmt(p.free)}</b></>}
          </span>
        </summary>
        <div className="space-y-3 px-4 pb-4">
          <div aria-hidden className="flex h-2.5 overflow-hidden rounded-full bg-sand-100">
            {rows.map((r) => <span key={r.label} className={r.bar} style={{ width: `${(r.value / size) * 100}%` }} />)}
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
