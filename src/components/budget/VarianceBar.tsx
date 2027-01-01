"use client";

import type { BudgetTotals } from "@/types/budget";
import { currencySymbol, formatAmount, formatMoney, formatNumber } from "@/lib/format";
import type { NetTotals } from "@/lib/income";
import { useState, type ReactNode } from "react";
import type { Spendable } from "@/lib/accounting";
import { Sheet } from "../ui";
import { Icon } from "../Icon";
import { fit } from "@/lib/fit";
import { cx } from "../ui";


/** شريط الملخص الثابت: المخطط (شامل الاحتياطي) مقابل الفعلي، الانحراف، ونصيب الفرد */
export function VarianceBar({ totals, currency, contingencyPercent, className, sticky = true, running, onBack, away = false, building = false, spend, onReleaseSavings }: { /** «حوّل الوفر للمتاح» بقرار المستخدم */ onReleaseSavings?: () => void; /** «كم أقدر أصرف الحين» وتفاصيله */ spend?: Spendable; /** مشروع تحت التنفيذ: المتبقي ليس وفرًا، ونعرض نسبة استهلاك الميزانية بدل الفرق */ building?: boolean; /** زر رجوع يظهر في الشريط بعد ما يختفي رأس الصفحة */ onBack?: () => void; away?: boolean; /** المشروع القائم: كل الدخل والمصاريف والصافي بدل الميزانية */ running?: NetTotals; totals: BudgetTotals; currency: string; contingencyPercent: number; className?: string; sticky?: boolean }) {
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
          <Stat unit label="كل الدخل" value={running.income} currency={currency} info="كل الدخل المسجّل في المشروع من أول ما بدأ تسجيل الدخل." />
          <Stat label="كل المصاريف" value={running.expenses} currency={currency} info="كل اللي اندفع على المشروع: كلفة البناء والمصاريف بعدها." />
          <Stat label="الصافي" value={running.net} currency={currency} tone={loss ? "over" : running.net > 0.004 ? "up" : undefined} info="كل الدخل ناقص كل المصاريف. بالسالب يعني المصاريف أكثر من الدخل للحين." />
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
        <Stat unit label={contingencyPercent > 0 ? "مع الاحتياطي" : "المخطط"} value={totals.plannedWithContingency} currency={currency} info={contingencyPercent > 0 ? `الميزانية ${formatMoney(totals.plannedBase, currency)} + احتياطي ${formatNumber(contingencyPercent, 0)}٪ (${formatMoney(totals.contingencyAmount, currency)}).` : `الميزانية اللي حطيتها: ${formatMoney(totals.plannedBase, currency)}.`} />
        <Stat label="المدفوع" value={totals.actualTotal} currency={currency} tone={over ? "over" : undefined} info="مجموع اللي اندفع فعلاً في كل البنود، وينقص منه أي مبلغ مسترجع. البنود المخططة اللي ما اندفعت ما تدخل." />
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
        {spend && !building ? (
          <SpendStat spend={spend} currency={currency} onRelease={onReleaseSavings} />
        ) : (
        <Stat label={building ? "باقي من الميزانية" : "المتبقي"} value={totals.remainingBudget} currency={currency} tone={totals.remainingBudget < -0.004 ? "over" : totals.remainingBudget > 0.004 && !building ? "up" : undefined} info={`${contingencyPercent > 0 ? "المخطط مع الاحتياطي" : "المخطط"} ${formatMoney(totals.plannedWithContingency, currency)} ناقص المدفوع ${formatMoney(totals.actualTotal, currency)}.`} />
        )}
        </div>
      </div>
      {/* أنوار المشهد هي مؤشر الصرف، وتبقى النسبة لقارئ الشاشة */}
      <div className="sr-only" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="نسبة المدفوع من المخطط" />
    </div>
  );
}

function Stat({ label, value, currency, tone, unit = false, info }: { label: string; value: number; currency: string; tone?: "over" | "up"; /** العملة تُكتب مرة واحدة عند أول رقم */ unit?: boolean; /** ⓘ: كيف انحسب الرقم */ info?: string }) {
  const [open, setOpen] = useState(false);
  const body = (
    <>
      <p className="head-muted flex gap-1 text-xs"><span className="truncate">{label}</span>{unit && <span className="shrink-0">{currencySymbol(currency)}</span>}{info && <span aria-hidden className="shrink-0">ⓘ</span>}</p>
      <p style={fit(formatAmount(value, currency))} className={cx("num fit [--max:1.25rem] font-semibold leading-snug", tone === "over" && "head-accent", tone === "up" && "head-up")}>
        {formatAmount(value, currency)}
      </p>
    </>
  );
  if (!info) return <div className="fit-box min-w-0" title={formatMoney(value, currency)}>{body}</div>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="fit-box min-w-0 text-start" title={formatMoney(value, currency)} aria-haspopup="dialog">{body}</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <div className="space-y-3 text-sm">
          <p className="rounded-2xl bg-sand-50 p-3 text-center"><b className="num text-2xl">{formatMoney(value, currency)}</b></p>
          <p className="leading-relaxed text-ink-700">{info}</p>
        </div>
      </Sheet>
    </>
  );
}

/** الرقم الرئيسي «تقدر تصرف»، وضغطه يفتح من وين جا */
function SpendStat({ spend, currency, onRelease }: { spend: Spendable; currency: string; onRelease?: () => void }) {
  const [open, setOpen] = useState(false);
  const m = (v: number) => formatMoney(v, currency);
  const over = spend.available < -0.004;
  const rows: { label: string; value: number; sign?: "+" | "−"; hint: string }[] = [
    { label: "الميزانية", value: spend.budget, hint: "المبلغ اللي حطيته للحدث" },
    { label: "محجوز للبنود", value: spend.reserved, sign: "−", hint: "خطة البنود كلها، أو المدفوع مع المخطط لو صار أكثر منها" },
  ];
  const parts: { label: string; value: number; hint: string }[] = [
    { label: "منه مدفوع", value: spend.paid, hint: "اندفع فعلاً ودخل في القسمة" },
    ...(spend.unpaidPlanned > 0 ? [{ label: "منه مخطط ما اندفع", value: spend.unpaidPlanned, hint: "فلوسه محجوزة لين يندفع" }] : []),
  ];
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="fit-box min-w-0 text-start" title={m(spend.available)} aria-haspopup="dialog">
        <p className="head-muted flex gap-1 text-xs"><span className="truncate">{over ? "متجاوز" : "تقدر تصرف"}</span><span aria-hidden className="shrink-0">ⓘ</span></p>
        <p style={fit(formatAmount(spend.available, currency))} className={cx("num fit [--max:1.25rem] font-semibold leading-snug", over ? "head-accent" : "head-up")}>{formatAmount(Math.abs(spend.available), currency)}</p>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="كم تقدر تصرف الحين">
        <div className="space-y-3 text-sm">
          <p className={cx("rounded-2xl p-3 text-center", over ? "bg-over-50 text-over-600" : "bg-save-50 text-save-600")}>
            <span className="block text-xs">{over ? "صرفت والمخطط أكثر من الميزانية بـ" : "تقدر تصرف على شي جديد"}</span>
            <b className="num text-2xl">{m(Math.abs(spend.available))}</b>
          </p>
          <ul className="divide-y divide-sand-100 rounded-2xl border border-sand-200">
            {rows.map((r, i) => (
              <li key={i} className="flex items-start justify-between gap-3 px-3 py-2">
                <span className="min-w-0"><span className="block font-semibold text-ink-900">{r.label}</span><span className="block text-xs text-ink-500">{r.hint}</span></span>
                <span className="num shrink-0 font-semibold">{r.sign ? r.sign + " " : ""}{m(r.value)}</span>
              </li>
            ))}
            <li className="flex items-center justify-between gap-3 bg-sand-50 px-3 py-2 font-bold"><span>{over ? "= متجاوز" : "= تقدر تصرف"}</span><span className="num">{m(spend.available)}</span></li>
          </ul>
          <ul className="space-y-1 text-xs text-ink-700">
            {parts.map((r) => <li key={r.label} className="flex justify-between gap-3"><span>{r.label} <span className="text-ink-500">· {r.hint}</span></span><span className="num shrink-0">{m(r.value)}</span></li>)}
            {spend.reserve > 0 && <li className="flex justify-between gap-3"><span>الاحتياطي <span className="text-ink-500">· على جنب للطوارئ، فوق الرقم</span></span><span className="num shrink-0">{m(spend.reserve)}</span></li>}
            <li className="flex justify-between gap-3"><span>الباقي كله بدون صرف <span className="text-ink-500">· مع الاحتياطي</span></span><span className="num shrink-0">{m(spend.unspent)}</span></li>
          </ul>
          {Math.abs(spend.savings) > 0.004 && <p className="text-xs text-ink-500">{spend.savings > 0 ? `البنود المدفوعة جت أقل من خطتها بـ ${m(spend.savings)}. يبقى محجوز لها لين تحوّله للمتاح.` : `البنود المدفوعة جت أكثر من خطتها بـ ${m(-spend.savings)}.`}</p>}
          {spend.savings > 0.004 && onRelease && (
            <button type="button" onClick={() => { onRelease(); setOpen(false); }} className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-save-600 px-4 text-sm font-bold text-white">
              حوّل الوفر للمتاح ({m(spend.savings)})
            </button>
          )}
        </div>
      </Sheet>
    </>
  );
}
