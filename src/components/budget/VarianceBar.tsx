"use client";

import type { BudgetTotals } from "@/types/budget";
import { currencySymbol, formatAmount, formatMoney, formatNumber } from "@/lib/format";
import { cx } from "../ui";
import { useCountUp } from "../motion";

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
          {totals.actualTotal <= 0.004 ? (
            <p className="head-muted truncate text-sm font-semibold leading-8">لم يبدأ الصرف</p>
          ) : (
            <p className={cx("num truncate text-xl font-semibold leading-snug", over && "head-accent")} title={over ? "أعلى من الخطة" : saved ? "أقل من الخطة" : "مطابق للخطة"}>
              <span className="sr-only">{over ? "أعلى من الخطة بـ " : saved ? "أقل من الخطة بـ " : ""}</span>
              <span aria-hidden>{over ? "▲ " : saved ? "▼ " : ""}</span>
              {formatAmount(Math.abs(totals.variance), currency)}
              <span className="head-muted ms-1 text-2xs">{currencySymbol(currency)}</span>
              {(over || saved) && totals.variancePercent != null && <span className="head-muted text-xs"> · <bdi dir="ltr">{formatNumber(Math.abs(totals.variancePercent), 0)}%</bdi></span>}
            </p>
          )}
        </div>
        <Stat label="المتبقي" value={totals.remainingBudget} currency={currency} tone={totals.remainingBudget < -0.004 ? "over" : totals.remainingBudget > 0.004 ? "up" : undefined} />
      </div>
      {/* شريط التقدم داخل الكتلة، رفيع وبحواف دائرية، لا يمتد للأطراف فلا يبدو خطاً فاصلاً */}
      <div className="mx-auto max-w-5xl px-5 pb-4">
        <div className="h-1 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="نسبة المدفوع من المخطط">
          <div className={cx("bar-fill h-full rounded-full", pct > 0 && "bar-grow", over ? "head-fill-over" : near ? "head-fill-near" : "head-fill")} style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, currency, tone }: { label: string; value: number; currency: string; tone?: "over" | "up" }) {
  const [shown, dir] = useCountUp(value);
  return (
    <div className="min-w-0" title={formatMoney(value, currency)}>
      <p className="head-muted truncate text-xs">{label}</p>
      <p className={cx("num truncate text-xl font-semibold leading-snug", tone === "over" && "head-accent", tone === "up" && "head-up", dir && `num-flash-${dir}`)}>
        {formatAmount(shown === value ? value : Math.round(shown), currency)}
        <span className="head-muted ms-1 text-2xs">{currencySymbol(currency)}</span>
      </p>
    </div>
  );
}
