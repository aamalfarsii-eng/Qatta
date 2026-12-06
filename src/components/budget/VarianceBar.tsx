"use client";

import type { BudgetTotals } from "@/types/budget";
import { formatMoney, formatNumber } from "@/lib/format";
import { cx } from "../ui";

/** شريط الملخص الثابت: المخطط (شامل الاحتياطي) مقابل الفعلي، الانحراف، ونصيب الفرد */
export function VarianceBar({ totals, currency, contingencyPercent, className, sticky = true }: { totals: BudgetTotals; currency: string; contingencyPercent: number; className?: string; sticky?: boolean }) {
  const over = totals.variance > 0.004;
  const saved = totals.variance < -0.004;
  const pct = totals.plannedWithContingency > 0 ? Math.min(100, (totals.actualTotal / totals.plannedWithContingency) * 100) : totals.actualTotal > 0 ? 100 : 0;

  const near = !over && pct >= 85;
  const state = over ? "over" : near ? "near" : "healthy";

  return (
    <div data-budget={state} className={cx(sticky && "sticky top-0 z-30", "glass-dark overflow-hidden text-white", className)}>
      {/* توهج حالة الميزانية: فيروزي مطمئن، زعفراني قرب الحد، أحمر عند التجاوز */}
      <div aria-hidden className="pointer-events-none absolute -bottom-14 left-1/2 h-24 w-[80%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--glow)_45%,transparent),transparent)] blur-2xl transition-[background] duration-700" />
      <div className="relative mx-auto grid max-w-5xl grid-cols-2 gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-4">
        <Stat label={`المخطط + احتياطي ${contingencyPercent}%`} value={formatMoney(totals.plannedWithContingency, currency)} sub={totals.contingencyAmount > 0 ? `احتياطي ${formatMoney(totals.contingencyAmount, currency)}` : undefined} />
        <Stat label="الفعلي" value={formatMoney(totals.actualTotal, currency)} sub={`المتبقي ${formatMoney(totals.remainingBudget, currency)}`} />
        <div>
          <p className="text-[11px] text-teal-100">الفرق عن الخطة</p>
          <p className={cx("num text-lg font-black leading-tight", over ? "text-[#ff9b85]" : saved ? "text-[#8fe3b5]" : "text-white")}>
            {formatMoney(Math.abs(totals.variance), currency)}
          </p>
          <p className={cx("text-[11px] font-semibold", over ? "text-[#ff9b85]" : saved ? "text-[#8fe3b5]" : "text-teal-100")}>
            {over ? "▲ أكثر من الخطة" : saved ? "▼ أقل من الخطة" : "على الخطة تماماً"}
            {(over || saved) && totals.variancePercent != null && (
              <>
                {" بـ "}
                <span className="num">{formatNumber(Math.abs(totals.variancePercent), 1)}%</span>
              </>
            )}
          </p>
        </div>
        <Stat label="متوسط نصيب الحصة" value={formatMoney(totals.perShareActual, currency)} sub={`مخطط ${formatMoney(totals.perSharePlanned, currency)} · ${totals.totalWeight} حصة`} />
      </div>
      <div className="relative h-1 bg-black/25">
        <div
          className={cx("bar-fill h-full rounded-e-full", over ? "bg-[linear-gradient(90deg,#e0644e,#ff9b85)]" : near ? "bg-[linear-gradient(90deg,#d99a1e,#f3c45e)]" : "bg-[linear-gradient(90deg,#2aa194,#8fe3d5)]")}
          style={{ width: `${pct}%`, boxShadow: "0 0 12px color-mix(in srgb, var(--glow) 90%, transparent)" }}
        />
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
