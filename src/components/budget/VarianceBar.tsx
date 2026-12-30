"use client";

import type { BudgetTotals } from "@/types/budget";
import { currencySymbol, formatAmount, formatMoney, formatNumber } from "@/lib/format";
import type { NetTotals } from "@/lib/income";
import type { ReactNode } from "react";
import { Icon } from "../Icon";
import { waterLevel } from "@/lib/water";
import { cx } from "../ui";
import { Tank } from "../visual/Tank";


/** شريط الملخص الثابت: المخطط (شامل الاحتياطي) مقابل الفعلي، الانحراف، ونصيب الفرد */
export function VarianceBar({ totals, currency, contingencyPercent, className, sticky = true, running, onBack, away = false, of, drops }: { /** ما يعرضه الخزان وعدد بنوده: كل بند جديد يسقط عملة في الماء */ of?: string; drops?: number; /** زر رجوع يظهر في الشريط بعد ما يختفي رأس الصفحة */ onBack?: () => void; away?: boolean; /** المشروع القائم: كل الدخل والمصاريف والصافي بدل الميزانية */ running?: NetTotals; totals: BudgetTotals; currency: string; contingencyPercent: number; className?: string; sticky?: boolean }) {
  const back: ReactNode = onBack && away && (
    <button type="button" onClick={onBack} aria-label="رجوع" className="press drop-in grid size-11 shrink-0 place-items-center self-center rounded-full bg-white/10 hover:bg-white/20">
      <Icon name="back" size={18} />
    </button>
  );
  const box = cx(sticky && "variance-stick z-30", sticky && away && "is-away", "event-head", className);
  if (running) {
    const share = running.income > 0 ? Math.min(100, (running.expenses / running.income) * 100) : running.expenses > 0 ? 100 : 0;
    const loss = running.net < -0.004;
    return (
      <div className={box}>
        <Tank level={waterLevel(share, loss, 0.1, 0.66)} over={loss} of={of} drops={drops} />
        <div className="relative mx-auto flex max-w-[var(--bar-w,64rem)] gap-x-3 px-5 pb-4 pt-3">
          {back}
          <div className="grid min-w-0 flex-1 grid-cols-3 gap-x-4">
          <Stat label="كل الدخل" value={running.income} currency={currency} />
          <Stat label="كل المصاريف" value={running.expenses} currency={currency} />
          <Stat label="الصافي" value={running.net} currency={currency} tone={loss ? "over" : running.net > 0.004 ? "up" : undefined} />
          </div>
        </div>
        <div className="relative mx-auto max-w-[var(--bar-w,64rem)] px-5 pb-4">
          <div className="h-1 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={Math.round(share)} aria-valuemin={0} aria-valuemax={100} aria-label="نسبة المصاريف من الدخل">
            <div className={cx("bar-fill h-full rounded-full", loss ? "head-fill-over" : "head-fill")} style={{ width: `${share}%` }} />
          </div>
        </div>
      </div>
    );
  }
  const over = totals.variance > 0.004;
  const saved = totals.variance < -0.004;
  const pct = totals.plannedWithContingency > 0 ? Math.min(100, (totals.actualTotal / totals.plannedWithContingency) * 100) : totals.actualTotal > 0 ? 100 : 0;

  const near = !over && pct >= 85;
  const state = over ? "over" : near ? "near" : "healthy";

  return (
    <div data-budget={state} className={box}>
      {/* ثلاثة أرقام فقط بلا هللات، والتفاصيل (الاحتياطي ونصيب الحصة) في تبويباتها */}
      <Tank level={waterLevel(pct, over, 0.1, 0.66)} over={over} of={of} drops={drops} />
      <div className="relative mx-auto flex max-w-[var(--bar-w,64rem)] gap-x-3 px-5 pb-4 pt-3">
        {back}
        <div className="grid min-w-0 flex-1 grid-cols-3 gap-x-4 sm:grid-cols-4">
        <Stat label={contingencyPercent > 0 ? "مع الاحتياطي" : "المخطط"} value={totals.plannedWithContingency} currency={currency} />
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
        <Stat label={"المتبقي"} value={totals.remainingBudget} currency={currency} tone={totals.remainingBudget < -0.004 ? "over" : totals.remainingBudget > 0.004 ? "up" : undefined} />
        </div>
      </div>
      {/* شريط التقدم داخل الكتلة، رفيع وبحواف دائرية، لا يمتد للأطراف فلا يبدو خطاً فاصلاً */}
      <div className="relative mx-auto max-w-[var(--bar-w,64rem)] px-5 pb-4">
        <div className="h-1 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="نسبة المدفوع من المخطط">
          <div className={cx("bar-fill h-full rounded-full", pct > 0 && "bar-grow", over ? "head-fill-over" : near ? "head-fill-near" : "head-fill")} style={{ width: `${pct}%` }} />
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
        {formatAmount(value, currency)}
        <span className="head-muted ms-1 text-2xs">{currencySymbol(currency)}</span>
      </p>
    </div>
  );
}
