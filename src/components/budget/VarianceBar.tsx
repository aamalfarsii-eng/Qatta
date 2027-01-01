"use client";

import type { BudgetTotals } from "@/types/budget";
import { currencySymbol, formatAmount, formatMoney, formatNumber } from "@/lib/format";
import type { NetTotals } from "@/lib/income";
import type { ReactNode } from "react";
import { Icon } from "../Icon";
import { fit } from "@/lib/fit";
import { cx } from "../ui";


/** شريط الملخص الثابت: المخطط (شامل الاحتياطي) مقابل الفعلي، الانحراف، ونصيب الفرد */
export function VarianceBar({ totals, currency, contingencyPercent, className, sticky = true, running, onBack, away = false, building = false }: { /** مشروع تحت التنفيذ: المتبقي ليس وفرًا، ونعرض نسبة استهلاك الميزانية بدل الفرق */ building?: boolean; /** زر رجوع يظهر في الشريط بعد ما يختفي رأس الصفحة */ onBack?: () => void; away?: boolean; /** المشروع القائم: كل الدخل والمصاريف والصافي بدل الميزانية */ running?: NetTotals; totals: BudgetTotals; currency: string; contingencyPercent: number; className?: string; sticky?: boolean }) {
  const back: ReactNode = onBack && away && (
    <button type="button" onClick={onBack} aria-label="رجوع" className="press drop-in grid size-11 shrink-0 place-items-center self-center rounded-full bg-white/10 hover:bg-white/20">
      <Icon name="back" size={18} />
    </button>
  );
  const box = cx(sticky && "variance-stick z-30", sticky && away && "is-away", "event-head bar-glass", className);
  if (running) {
    const share = running.income > 0 ? Math.min(100, (running.expenses / running.income) * 100) : running.expenses > 0 ? 100 : 0;
    const loss = running.net < -0.004;
    return (
      <div className={box}>
        <div className="relative mx-auto flex max-w-[var(--bar-w,64rem)] gap-x-3 px-5 py-3">
          {back}
          <div className="grid min-w-0 flex-1 grid-cols-3 gap-x-3">
          <Stat unit label="كل الدخل" value={running.income} currency={currency} />
          <Stat label="كل المصاريف" value={running.expenses} currency={currency} />
          <Stat label="الصافي" value={running.net} currency={currency} tone={loss ? "over" : running.net > 0.004 ? "up" : undefined} />
          </div>
        </div>
        <div className="sr-only" role="progressbar" aria-valuenow={Math.round(share)} aria-valuemin={0} aria-valuemax={100} aria-label="نسبة المصاريف من الدخل" />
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
      <div className="relative mx-auto flex max-w-[var(--bar-w,64rem)] gap-x-3 px-5 py-3">
        {back}
        <div className="grid min-w-0 flex-1 grid-cols-3 gap-x-3 sm:grid-cols-4">
        <Stat unit label={contingencyPercent > 0 ? "مع الاحتياطي" : "المخطط"} value={totals.plannedWithContingency} currency={currency} />
        <Stat label="المدفوع" value={totals.actualTotal} currency={currency} tone={over ? "over" : undefined} />
        {/* الأخضر للمتبقي وحده، والمدفوع محايد ما لم يتجاوز الخطة */}
        {building ? (
          <div className="hidden min-w-0 sm:block">
            <p className="head-muted truncate text-xs">استهلاك الميزانية</p>
            <p className={cx("num truncate text-xl font-semibold leading-snug", over && "head-accent")}>{formatNumber(totals.plannedWithContingency > 0 ? (totals.actualTotal / totals.plannedWithContingency) * 100 : 0, 0)}٪</p>
          </div>
        ) : (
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
        )}
        {/* المشروع تحت التنفيذ: الباقي من الميزانية ليس وفرًا نهائيًا، فلا نلوّنه أخضر */}
        <Stat label={building ? "باقي من الميزانية" : "غير المصروف"} value={totals.remainingBudget} currency={currency} tone={totals.remainingBudget < -0.004 ? "over" : totals.remainingBudget > 0.004 && !building ? "up" : undefined} />
        </div>
      </div>
      {/* أنوار المشهد هي مؤشر الصرف، وتبقى النسبة لقارئ الشاشة */}
      <div className="sr-only" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="نسبة المدفوع من المخطط" />
    </div>
  );
}

function Stat({ label, value, currency, tone, unit = false }: { label: string; value: number; currency: string; tone?: "over" | "up"; /** العملة تُكتب مرة واحدة عند أول رقم */ unit?: boolean }) {

  return (
    <div className="fit-box min-w-0" title={formatMoney(value, currency)}>
      <p className="head-muted flex gap-1 text-xs"><span className="truncate">{label}</span>{unit && <span className="shrink-0">{currencySymbol(currency)}</span>}</p>
      <p style={fit(formatAmount(value, currency))} className={cx("num fit [--max:1.25rem] font-semibold leading-snug", tone === "over" && "head-accent", tone === "up" && "head-up")}>
        {formatAmount(value, currency)}
      </p>
    </div>
  );
}
