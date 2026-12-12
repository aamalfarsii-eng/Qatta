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
    <div data-budget={state} className={cx(sticky && "sticky top-0 z-30", "event-head", className)}>
      {/* ثلاثة أرقام فقط بلا هللات، والتفاصيل (الاحتياطي ونصيب الحصة) في تبويباتها */}
      <div className="mx-auto grid max-w-5xl grid-cols-3 gap-x-4 px-5 pb-4 pt-3 sm:grid-cols-4">
        <Stat label="المخطط" value={totals.plannedWithContingency} currency={currency} />
        <Stat label="المدفوع" value={totals.actualTotal} currency={currency} tone={totals.actualTotal <= 0.004 ? undefined : over ? "over" : "up"} />
        <div className="hidden min-w-0 sm:block">
          <p className="head-muted truncate text-xs">الفرق عن الخطة</p>
          <p className={cx("num truncate text-xl font-semibold leading-snug", over && "head-accent")}>
            {over ? "▲ " : saved ? "▼ " : ""}
            {formatNumber(Math.round(Math.abs(totals.variance)), 0)}
            {(over || saved) && totals.variancePercent != null && <span className="head-muted ms-1 text-xs">{formatNumber(Math.abs(totals.variancePercent), 0)}%</span>}
          </p>
        </div>
        <Stat label="المتبقي" value={totals.remainingBudget} currency={currency} tone={totals.remainingBudget < -0.004 ? "over" : totals.remainingBudget > 0.004 ? "up" : undefined} />
      </div>
      {/* شريط التقدم داخل الكتلة، رفيع وبحواف دائرية، لا يمتد للأطراف فلا يبدو خطاً فاصلاً */}
      <div className="mx-auto max-w-5xl px-5 pb-4">
        <div className="h-1 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="نسبة المدفوع من المخطط">
          <div className={cx("bar-fill h-full rounded-full", over ? "head-fill-over" : near ? "head-fill-near" : "head-fill")} style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, currency, tone }: { label: string; value: number; currency: string; tone?: "over" | "up" }) {
  return (
    <div className="min-w-0" title={formatMoney(value, currency)}>
      <p className="head-muted truncate text-xs">{label}</p>
      <p className={cx("num truncate text-xl font-semibold leading-snug", tone === "over" && "head-accent", tone === "up" && "head-up")}>
        {formatNumber(Math.round(value), 0)}
        <span className="head-muted ms-1 text-2xs">{currencySymbol(currency)}</span>
      </p>
    </div>
  );
}
