"use client";

import type { BudgetTotals } from "@/types/budget";
import { currencySymbol, formatMoney, formatNumber } from "@/lib/format";
import { cx } from "../ui";

/** شريط الملخص الثابت: المخطط (شامل الاحتياطي) مقابل الفعلي، الانحراف، ونصيب الفرد */
export function VarianceBar({ totals, currency, contingencyPercent, className, sticky = true }: { totals: BudgetTotals; currency: string; contingencyPercent: number; className?: string; sticky?: boolean }) {
  const over = totals.variance > 0.004;
  const saved = totals.variance < -0.004;
  const pct = totals.plannedWithContingency > 0 ? Math.min(100, (totals.actualTotal / totals.plannedWithContingency) * 100) : totals.actualTotal > 0 ? 100 : 0;

  const near = !over && pct >= 85;
  const state = over ? "over" : near ? "near" : "healthy";

  return (
    <div data-budget={state} className={cx(sticky && "sticky top-0 z-30", "glass-dark budget-summary overflow-hidden text-white", className)}>
      {/* توهج حالة الميزانية: فيروزي مطمئن، زعفراني قرب الحد، أحمر عند التجاوز */}
      <div aria-hidden className="pointer-events-none absolute -bottom-14 left-1/2 h-24 w-[80%] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--glow)_45%,transparent),transparent)] blur-2xl transition-[background] duration-700" />
      {/* ثلاثة أرقام فقط بلا هللات، والتفاصيل (الاحتياطي ونصيب الحصة) في تبويباتها */}
      <div className="relative mx-auto grid max-w-5xl grid-cols-3 gap-x-4 px-5 pb-3 pt-1 sm:grid-cols-4 sm:pt-2">
        <Stat label={contingencyPercent ? `المخطط مع الاحتياطي` : "المخطط"} value={totals.plannedWithContingency} currency={currency} />
        <Stat label="المدفوع" value={totals.actualTotal} currency={currency} />
        <div className="hidden min-w-0 sm:block">
          <p className="truncate text-xs text-teal-100/80">الفرق عن الخطة</p>
          <p className={cx("num truncate text-lg font-black leading-snug", over ? "text-[#ff9b85]" : saved ? "text-[#8fe3b5]" : "text-white")}>
            {over ? "▲ " : saved ? "▼ " : ""}
            {formatNumber(Math.round(Math.abs(totals.variance)), 0)}
            {(over || saved) && totals.variancePercent != null && <span className="ms-1 text-xs font-semibold">{formatNumber(Math.abs(totals.variancePercent), 0)}%</span>}
          </p>
        </div>
        <Stat label="المتبقي" value={totals.remainingBudget} currency={currency} tone={totals.remainingBudget < -0.004 ? "over" : undefined} />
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

function Stat({ label, value, currency, tone }: { label: string; value: number; currency: string; tone?: "over" }) {
  return (
    <div className="min-w-0" title={formatMoney(value, currency)}>
      <p className="truncate text-xs text-teal-100/80">{label}</p>
      <p className={cx("num truncate text-lg font-black leading-snug", tone === "over" && "text-[#ff9b85]")}>
        {formatNumber(Math.round(value), 0)}
        <span className="ms-1 text-2xs font-semibold text-teal-100/80">{currencySymbol(currency)}</span>
      </p>
    </div>
  );
}
