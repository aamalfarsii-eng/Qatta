"use client";

import { useMemo, useState } from "react";
import type { CategoryKey, EventBundle, ExpenseItem, PlannerScenario, ScenarioKey } from "@/types/budget";
import { CATEGORY_ICONS, CATEGORY_KEYS, CATEGORY_LABELS } from "@/types/budget";
import { computeTotals, currencyDecimals, eventDays, money, plannerBudget, plannerRoom, fitsPlannerRoom } from "@/lib/accounting";
import { formatMoney } from "@/lib/format";
import { generateScenarios, scenarioToItems } from "@/lib/planner";
import { AmountInput, Button, Card, Field, SectionTitle, Sheet, TextInput, cx } from "../ui";
import { Glyph } from "../Icon";

const SCENARIO_STYLE: Record<ScenarioKey, string> = {
  economy: "border-save-600/30",
  balanced: "border-teal-600 ring-2 ring-teal-100",
  comfort: "border-saffron-500/50",
};

export function SmartPlanner({ bundle, onApply }: { bundle: EventBundle; onApply: (items: ExpenseItem[]) => void }) {
  const { event, items } = bundle;
  const cur = event.baseCurrency;
  const totals = computeTotals(bundle);
  // السيناريو المفتوح للمراجعة: تُعدّل بنوده ومبالغه قبل إضافتها
  const [draft, setDraft] = useState<PlannerScenario | null>(null);
  // يتبع المتاح كلما تغيّرت البنود، إلى أن يكتب المستخدم مبلغًا بنفسه
  const [typed, setBudget] = useState<number | null | undefined>(undefined);
  const budget = typed === undefined ? plannerBudget(bundle) : typed;
  const [days, setDays] = useState<number | null>(eventDays(event.startDate, event.endDate));
  // افتراضياً نتخطى التصنيفات التي فيها بنود محجوزة/مدفوعة
  const [skip, setSkip] = useState<CategoryKey[]>(() =>
    CATEGORY_KEYS.filter((k) => items.some((i) => i.categoryKey === k && i.status !== "planned")),
  );

  const scenarios = useMemo(
    () => generateScenarios({ availableBudget: budget ?? 0, days: days ?? 1, totalWeight: totals.totalWeight, skipCategories: skip }),
    [budget, days, totals.totalWeight, skip],
  );

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <SectionTitle hint="بدون إنترنت: نوزّع الميزانية المتبقية على الأيام ونقترح 3 سيناريوهات تتحول لبنود مخططة بضغطة واحدة">المساعد السريع</SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`الميزانية المتاحة (${cur})`} hint={event.budgetMode === "top_down" ? "المتاح للتخطيط دون الاحتياطي" : "مبلغ جديد يُضاف فوق بنودك الحالية"}>
            <AmountInput value={budget} onCommit={setBudget} nullable placeholder="0" />
          </Field>
          <Field label="عدد الأيام">
            <AmountInput value={days} onCommit={(v) => setDays(v == null ? null : Math.max(1, Math.round(v)))} nullable placeholder="1" />
          </Field>
        </div>
        <p className="mb-1.5 mt-3 text-xs font-semibold text-ink-700">التصنيفات المشمولة</p>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_KEYS.map((k) => {
            const off = skip.includes(k);
            return (
              <button
                key={k}
                onClick={() => setSkip(off ? skip.filter((x) => x !== k) : [...skip, k])}
                className={cx(
                  "rounded-full border px-2.5 py-1 text-xs font-semibold",
                  off ? "border-sand-200 bg-sand-100 text-ink-500 line-through" : "border-teal-600 bg-teal-50 text-teal-900",
                )}
              >
                <Glyph e={CATEGORY_ICONS[k]} size={15} /> {CATEGORY_LABELS[k]}
              </button>
            );
          })}
        </div>
      </Card>

      {(budget ?? 0) <= 0 ? (
        <p className="rounded-xl bg-sand-100 p-4 text-center text-sm text-ink-500">أدخل الميزانية المتاحة لعرض السيناريوهات.</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {scenarios.map((s) => (
            <Card key={s.key} className={cx("flex flex-col p-4", SCENARIO_STYLE[s.key])}>
              <div className="flex items-baseline justify-between">
                <p className="text-lg font-black">{s.label}</p>
                <p className="num text-lg font-black text-teal-800">{formatMoney(s.total, cur)}</p>
              </div>
              <p className="mt-1 text-xs text-ink-500">{s.description}</p>
              <div className="my-3 grid grid-cols-2 gap-2 text-center text-xs">
                <div className="rounded-lg bg-sand-50 p-2">
                  <p className="text-ink-500">لليوم</p>
                  <p className="num font-bold">{formatMoney(s.perDay, cur)}</p>
                </div>
                <div className="rounded-lg bg-sand-50 p-2">
                  <p className="text-ink-500">للحصة</p>
                  <p className="num font-bold">{formatMoney(s.perShare, cur)}</p>
                </div>
              </div>
              <ul className="flex-1 space-y-1.5 text-xs">
                {s.lines.map((l) => (
                  <li key={l.categoryKey} className="flex justify-between gap-2">
                    <span className="text-ink-700">
                      <Glyph e={CATEGORY_ICONS[l.categoryKey]} size={15} /> {l.title}
                    </span>
                    <span className="num shrink-0 font-semibold">{formatMoney(l.amount, cur)}</span>
                  </li>
                ))}
              </ul>
              <Button className="mt-4 w-full" variant={s.key === "balanced" ? "primary" : "secondary"} onClick={() => setDraft(s)}>
                راجع وعدّل ثم أضف
              </Button>
            </Card>
          ))}
        </div>
      )}
      <Sheet open={!!draft} onClose={() => setDraft(null)} title={draft ? `مراجعة التوزيع · ${draft.label}` : "مراجعة التوزيع"}>
        {draft && (
          <ScenarioReview
            key={draft.key}
            bundle={bundle}
            scenario={draft}
            onApply={(rows) => {
              setDraft(null);
              onApply(rows);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

/** مراجعة السيناريو قبل الإضافة: اسم كل بند ومبلغه، وإزالة ما لا يلزم */
function ScenarioReview({ bundle, scenario, onApply }: { bundle: EventBundle; scenario: PlannerScenario; onApply: (rows: ExpenseItem[]) => void }) {
  const cur = bundle.event.baseCurrency;
  const [lines, setLines] = useState(() => scenario.lines.filter((l) => l.amount > 0));
  const rows = scenarioToItems(bundle.event, { ...scenario, lines });
  const total = money(cur).sum(lines.map((l) => l.amount));
  const fits = fitsPlannerRoom(bundle, rows);
  const room = bundle.event.budgetMode === "top_down" && bundle.event.totalBudget ? plannerRoom(bundle) : null;
  const change = (at: number, next: Partial<(typeof lines)[number]>) => setLines((xs) => xs.map((l, i) => (i === at ? { ...l, ...next } : l)));
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {lines.map((l, i) => (
          <li key={l.categoryKey} className="rounded-xl bg-sand-50 p-3">
            <p className="mb-1.5 flex items-center justify-between gap-2 text-xs font-semibold text-ink-700">
              <span><Glyph e={CATEGORY_ICONS[l.categoryKey]} size={15} /> {CATEGORY_LABELS[l.categoryKey]}</span>
              <button type="button" className="min-h-11 px-2 text-over-600" onClick={() => setLines((xs) => xs.filter((_, n) => n !== i))}>إزالة</button>
            </p>
            <TextInput aria-label={`اسم البند · ${CATEGORY_LABELS[l.categoryKey]}`} value={l.title} maxLength={120} onChange={(e) => change(i, { title: e.target.value })} />
            {/* العنوان المقترح يذكر نصيب اليوم من المبلغ القديم، فيُزال مع تغيير المبلغ */}
            <div className="mt-2">
              <AmountInput ariaLabel={`المبلغ · ${CATEGORY_LABELS[l.categoryKey]}`} value={l.amount} precision={currencyDecimals(cur)} onCommit={(v) => change(i, { amount: Math.max(0, v ?? 0), title: scenario.lines.some((o) => o.title === l.title) ? l.title.split(" — ")[0] : l.title })} />
            </div>
          </li>
        ))}
      </ul>
      <div className="flex items-baseline justify-between gap-3 border-t border-sand-200 pt-3">
        <span className="font-semibold">المجموع</span>
        <span className={cx("num text-lg font-bold", fits ? "text-ink-900" : "text-over-600")}>{formatMoney(total, cur)}</span>
      </div>
      {room != null && <p className="text-xs text-ink-500">المتاح دون الاحتياطي <span className="num font-bold">{formatMoney(room, cur)}</span></p>}
      {!fits && <p role="alert" className="rounded-xl bg-over-50 p-3 text-sm text-over-600">المجموع يتجاوز المتاح دون الاحتياطي. خفّض مبلغًا أو أزل بندًا.</p>}
      <Button size="lg" className="w-full" disabled={!rows.length || !fits} onClick={() => onApply(rows)}>
        {rows.length ? `أضف ${rows.length} بنود للميزانية` : "لا توجد بنود"}
      </Button>
      <p className="text-center text-xs text-ink-500">تقدر تلغيها لاحقًا من نفس الصفحة ما دامت غير محجوزة أو مدفوعة.</p>
    </div>
  );
}
