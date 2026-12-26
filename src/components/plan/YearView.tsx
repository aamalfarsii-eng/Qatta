"use client";

import { useState } from "react";
import { buildYearClose, isYearClosed, pocketBalance, pocketOfKind, reopenYear, yearClosePreview, yearSummary } from "@/lib/plan";
import { formatMonth } from "@/lib/monthly";
import { AmountInput, Badge, Button, Card, Field, cx } from "../ui";
import { Chevron } from "../FocusCard";
import type { PlanCtx } from "./PlanHome";
import { dateLocale, getLang, t } from "@/lib/i18n";
import { downloadText, printHtml, tableCsv, tablePrintHtml } from "@/lib/tableExport";

export function YearView({ ctx }: { ctx: PlanCtx }) {
  const { plan, money } = ctx;
  const [year, setYear] = useState(() => Number(ctx.monthKey.slice(0, 4)));
  const y = yearSummary(plan, year);
  const max = Math.max(1, ...y.rows.map((r) => Math.max(r.income, r.spent)));
  const saved = plan.pockets.filter((p) => !p.ownerId || p.ownerId === ctx.meId).reduce((a, p) => a + pocketBalance(plan, p.id), 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button className="press grid size-9 place-items-center rounded-full bg-sand-100 text-lg" aria-label="السنة السابقة" onClick={() => setYear(year - 1)}>
          <Chevron to="start" />
        </button>
        <p className="num font-display text-2xl font-bold text-teal-900">{year}</p>
        <button className="press grid size-9 place-items-center rounded-full bg-sand-100 text-lg" aria-label="السنة التالية" onClick={() => setYear(year + 1)}>
          <Chevron to="end" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          ["الدخل", y.income, "text-teal-900"],
          ["المصروف", y.spent, "text-ink-900"],
          ["للفائض", y.saved, "text-save-600"],
        ].map(([label, v, cls]) => (
          <Card key={label as string} className="!px-1 py-3 text-center">
            <p className="text-xs text-ink-500">{label}</p>
            <p className={cx("num mt-0.5 text-sm font-bold", cls as string)}>{money(v as number)}</p>
          </Card>
        ))}
      </div>

      {y.rows.length>0&&(()=>{
        const head=[t("الشهر"),t("الدخل"),t("المصروف"),t("للجيوب"),t("المتبقي"),t("الحالة")];
        const rows=y.rows.map(r=>[formatMonth(r.key),money(r.income),money(r.spent),money(r.saved),money(r.remaining),t(r.closed?"مقفل":"مفتوح")]);
        const foot=[t("المجموع"),money(y.income),money(y.spent),money(y.saved),"",""];
        const title=t("حسبة · التقرير السنوي")+" "+year;
        return <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={()=>{
            const n=(v:number)=>Math.round(v*100)/100;
            const cur=plan.household.currency;
            downloadText(tableCsv(head.map((h,i)=>i>0&&i<5?h+" ("+cur+")":h),[...y.rows.map(r=>[formatMonth(r.key),n(r.income),n(r.spent),n(r.saved),n(r.remaining),t(r.closed?"مقفل":"مفتوح")]),[t("المجموع"),n(y.income),n(y.spent),n(y.saved),"",""]]),"hasba-"+year+".csv");
          }}>Excel</Button>
          <Button variant="secondary" onClick={()=>printHtml(tablePrintHtml({title,subtitle:plan.household.name,head,rows,foot,lang:getLang()}))}>PDF</Button>
        </div>;
      })()}
      {y.rows.length === 0 ? (
        <Card className="p-6 text-center text-sm text-ink-500">ما فيه شهور مسجلة في {year}.</Card>
      ) : (
        <Card className="p-4">
          <div className="mb-3 flex items-center gap-4 text-xs text-ink-500">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-teal-700" /> الدخل
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-saffron-500" /> المصروف
            </span>
          </div>
          <ul className="space-y-3">
            {y.rows.map((r) => (
              <li key={r.key} className={r.closed ? "is-done" : undefined}>
                <button className="w-full text-start" onClick={() => {
                    ctx.setMonthKey(r.key);
                    ctx.setTab("month");
                  }}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold">
                      {formatMonth(r.key)} {r.closed && <Badge tone="teal">مقفل</Badge>}
                    </span>
                    <span className={cx("num text-xs font-bold", r.remaining < 0 ? "text-over-600" : "text-ink-700")}>{money(r.remaining)}</span>
                  </div>
                  <div className="mt-1 space-y-1">
                    <span className="bar-fill block h-1.5 rounded-full bg-teal-700" style={{ width: `${(r.income / max) * 100}%` }} />
                    <span className="bar-fill block h-1.5 rounded-full bg-saffron-500" style={{ width: `${(r.spent / max) * 100}%` }} />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {y.rows.length > 0 && <YearCloseCard key={year} ctx={ctx} year={year} />}

      <Card className="flex items-center justify-between p-4">
        <div>
          <p className="text-xs text-ink-500">مجموع الفائض الآن</p>
          <p className="num font-display text-2xl font-bold text-teal-900">{money(saved)}</p>
        </div>
        <button className="text-xs font-semibold text-teal-700 underline underline-offset-4" onClick={() => ctx.setTab("pockets")}>
          الفائض
        </button>
      </Card>
    </div>
  );
}

function YearCloseCard({ ctx, year }: { ctx: PlanCtx; year: number }) {
  const { plan, money } = ctx;
  const closed = isYearClosed(plan, year);
  const pre = yearClosePreview(plan, year);
  const [toE, setToE] = useState(pre.toEmergency);
  const [toI, setToI] = useState(pre.toInvestment);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const rec = plan.household.settings.closedYears?.[String(year)];
  const moved = plan.transfers.filter((t) => rec?.transferIds.includes(t.id));
  const pocketName = (id: string | null) => plan.pockets.find((p) => p.id === id)?.name ?? "فائض";
  const hasE = !!pocketOfKind(plan, "emergency");
  const hasI = !!pocketOfKind(plan, "investment");
  const over = toE + toI > pre.treasuryBalance;

  if (closed) {
    return (
      <Card className="relative overflow-hidden p-4">
        
        <div className="relative">
          <p className="font-display text-lg font-bold text-teal-900">سنة {year} مقفلة</p>
          <p className="mt-0.5 text-xs text-ink-500">
            {rec?.at ? `أُقفلت في ${new Intl.DateTimeFormat(dateLocale(), { day: "numeric", month: "long", year: "numeric" }).format(new Date(rec.at))}. ` : ""}
            شهورها ما تنفتح إلا لو فتحت السنة.
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {moved.map((t) => (
              <li key={t.id} className="flex justify-between gap-3">
                <span className="text-ink-700">من الخزينة إلى {pocketName(t.toRef)}</span>
                <span className="num font-bold">{money(t.amount)}</span>
              </li>
            ))}
            {moved.length === 0 && <li className="text-ink-500">ما انتقل شيء من الخزينة.</li>}
          </ul>
          {ctx.manager &&
            (confirm ? (
              <div className="mt-3 flex gap-2">
                <Button
                  variant="secondary"
                  className="flex-1"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const back = reopenYear(plan, year);
                    if (await ctx.saveHousehold(back.household)) {
                      if (back.transferIds.length) await ctx.removeTransfers(back.transferIds, `رجعت سنة ${year} مفتوحة`);
                      else ctx.notify(`رجعت سنة ${year} مفتوحة`);
                    }
                    setBusy(false);
                    setConfirm(false);
                  }}
                >
                  افتح السنة وألغِ التوزيع
                </Button>
                <Button variant="ghost" onClick={() => setConfirm(false)}>
                  تراجع
                </Button>
              </div>
            ) : (
              <button className="mt-3 text-xs font-semibold text-teal-700 underline underline-offset-4" onClick={() => setConfirm(true)}>
                إعادة فتح السنة
              </button>
            ))}
        </div>
      </Card>
    );
  }

  if (!ctx.manager) return null;

  return (
    <Card className="p-4">
      <p className="font-display text-lg font-bold text-teal-900">إقفال سنة {year}</p>
      {pre.openMonths.length > 0 ? (
        <>
          <p className="mt-1 text-sm text-ink-700">اقفل هذي الشهور أول، وبعدها تقدر تقفل السنة:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {pre.openMonths.map((k) => (
              <button
                key={k}
                className="press rounded-full bg-sand-100 px-3 py-1.5 text-xs font-semibold text-ink-900"
                onClick={() => {
                  ctx.setMonthKey(k);
                  ctx.setTab("month");
                }}
              >
                {formatMonth(k)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink-700">
            دخل الخزينة هذي السنة <b className="num">{money(Math.max(0, pre.treasuryGrowth))}</b>، ورصيدها الآن <b className="num">{money(pre.treasuryBalance)}</b>.
            وزّع منها اللي تبي، والباقي يبقى في الخزينة.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {hasE && (
              <Field label="للطوارئ" hint={pre.toEmergency > 0 ? `المقترح ${money(pre.toEmergency)} يكمّل الهدف` : "الهدف مكتمل أو ما له هدف"}>
                <AmountInput value={toE} onCommit={(v) => setToE(v ?? 0)} ariaLabel="المبلغ للطوارئ" />
              </Field>
            )}
            {hasI && (
              <Field label="للاستثمار" hint={`المقترح ${money(pre.toInvestment)}`}>
                <AmountInput value={toI} onCommit={(v) => setToI(v ?? 0)} ariaLabel="المبلغ للاستثمار" />
              </Field>
            )}
          </div>
          {over && <p className="mt-2 text-xs text-over-600">المجموع أكبر من رصيد الخزينة، بننقل بقدر الرصيد بس.</p>}
          <Button
            className="mt-3 w-full"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const latest = await ctx.reread();
              if (!latest) return setBusy(false);
              if (yearClosePreview(latest, year).treasuryBalance !== pre.treasuryBalance) {
                ctx.notify("تغيّر رصيد الخزينة من جهاز آخر. راجع المبالغ ثم أقفل السنة.");
                return setBusy(false);
              }
              const { household, transfers } = buildYearClose(latest, year, { toEmergency: toE, toInvestment: toI }, ctx.profile.id);
              const ok = transfers.length ? await ctx.saveTransfers(transfers) : true;
              if (ok) await ctx.saveHousehold(household, `انقفلت سنة ${year}`);
              setBusy(false);
            }}
          >
            إقفال السنة
          </Button>
        </>
      )}
    </Card>
  );
}

