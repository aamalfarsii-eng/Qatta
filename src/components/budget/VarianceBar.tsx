"use client";

import type { BudgetTotals } from "@/types/budget";
import { formatMoney, formatPercent } from "@/lib/format";
import { cx } from "../ui";

/** شريط الملخص الثابت: المخطط (شامل الاحتياطي) مقابل الفعلي، الانحراف، ونصيب الفرد */
export function VarianceBar({ totals, currency, contingencyPercent, className, sticky = true }: { totals: BudgetTotals; currency: string; contingencyPercent: number; className?: string; sticky?: boolean }) {
  const over = totals.variance > 0.004;
  const saved = totals.variance < -0.004;
  const pct = totals.plannedWithContingency > 0 ? Math.min(100, (totals.actualTotal / totals.plannedWithContingency) * 100) : totals.actualTotal > 0 ? 100 : 0;

  return (
    <div className={cx(sticky && "sticky top-0 z-30", "border-b border-teal-950/20 bg-teal-900 text-white shadow-md", className)}>
      <div className="mx-auto grid max-w-5xl grid-cols-2 gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-4">
        <Stat label={`المخطط + احتياطي ${contingencyPercent}%`} value={formatMoney(totals.plannedWithContingency, currency)} sub={totals.contingencyAmount > 0 ? `احتياطي ${formatMoney(totals.contingencyAmount, currency)}` : undefined} />
        <Stat label="الفعلي" value={formatMoney(totals.actualTotal, currency)} sub={`المتبقي ${formatMoney(totals.remainingBudget, currency)}`} />
        <div>
          <p className="text-[11px] text-teal-100">الانحراف</p>
          <p className={cx("num text-lg font-black leading-tight", over ? "text-[#ff9b85]" : saved ? "text-[#8fe3b5]" : "text-white")}>
            {totals.variance > 0 ? "+" : ""}
            {formatMoney(totals.variance, currency)}
          </p>
          <p className={cx("text-[11px] font-semibold", over ? "text-[#ff9b85]" : saved ? "text-[#8fe3b5]" : "text-teal-100")}>
            {over ? "▲ تجاوز " : saved ? "▼ توفير " : ""}
            <span className="num">{formatPercent(totals.variancePercent)}</span>
          </p>
        </div>
        <Stat label="متوسط نصيب الحصة" value={formatMoney(totals.perShareActual, currency)} sub={`مخطط ${formatMoney(totals.perSharePlanned, currency)} · ${totals.totalWeight} حصة`} />
      </div>
      <div className="h-1 bg-teal-950/40">
        <div className={cx("h-full transition-all", over ? "bg-over-600" : "bg-saffron-500")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[11px] text-teal-100">{label}</p>
      <p className="num text-lg font-black leading-tight">{value}</p>
      {sub && <p className="num truncate text-[11px] text-teal-100/80">{sub}</p>}
    </div>
  );
}
