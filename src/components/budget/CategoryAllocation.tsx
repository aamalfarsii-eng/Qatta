"use client";

import { useState } from "react";
import type { BudgetCategory, EventBundle } from "@/types/budget";
import { CATEGORY_ICONS } from "@/types/budget";
import { computeCategoryBreakdown, computeTotals, money, suggestAllocations } from "@/lib/accounting";
import { formatMoney } from "@/lib/format";
import { t } from "@/lib/i18n";
import { AmountInput, Button, Card, SectionTitle, cx } from "../ui";
import { Glyph } from "../Icon";

/** تقسيم الميزانية الكلية على التصنيفات (نمط Top-Down) */
export function CategoryAllocation({ bundle, onChange }: { bundle: EventBundle; onChange: (categories: BudgetCategory[]) => void }) {
  const cur = bundle.event.baseCurrency;
  const totals = computeTotals(bundle);
  const breakdown = computeCategoryBreakdown(bundle);
  const {sum,round2}=money(cur);
  const allocatedSum = sum(bundle.categories.map(c=>c.allocatedAmount));
  const diff = round2(totals.plannedBase - allocatedSum);

  // تصنيفات عليها بنود مخططة لكن المخصص صفر: نقترح مطابقة المخصص بالبنود بضغطة
  const unmatched = bundle.categories.filter((c) => c.allocatedAmount <= 0 && (breakdown.find((x) => x.key === c.key)?.planned ?? 0) > 0);
  const matchItems = () =>
    onChange(bundle.categories.map((c) => (c.allocatedAmount > 0 ? c : { ...c, allocatedAmount: breakdown.find((x) => x.key === c.key)?.planned ?? 0 })));
  const itemsPlanned = sum(breakdown.map((b) => b.planned));
  const openToPlan = round2(totals.plannedBase - itemsPlanned);

  const autoAllocate = () => {
    const s = suggestAllocations(totals.plannedBase,undefined,cur);
    onChange(bundle.categories.map((c) => ({ ...c, allocatedAmount: s[c.key] })));
  };

  // قبل أي توزيع: بطاقة قصيرة بخطوة واضحة بدل خانات كلها أصفار، والخانات تنفتح لمن يبي يوزّع بنفسه
  const [manual, setManual] = useState(false);
  if (allocatedSum <= 0 && !manual) {
    return (
      <Card className="p-4">
        <SectionTitle hint={`الميزانية الكلية ${formatMoney(totals.plannedBase, cur)} قبل الاحتياطي`}>تقسيم الميزانية على التصنيفات</SectionTitle>
        <p className="text-sm text-ink-700">ما وزّعت الميزانية على التصنيفات بعد. التوزيع يبيّن لك أي تصنيف قرّب يخلص.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {unmatched.length > 0 && (
            <Button size="md" className="w-full" onClick={matchItems}>خصّص قدر المخطط في البنود</Button>
          )}
          {bundle.event.type === "trip" && (
            <Button size="sm" variant="secondary" className="flex-1" onClick={autoAllocate} disabled={totals.plannedBase <= 0}>توزيع مقترح</Button>
          )}
          <Button size="sm" variant="ghost" className="flex-1" onClick={() => setManual(true)}>وزّع بنفسك</Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-4">
      <SectionTitle
        hint={`الميزانية الكلية ${formatMoney(totals.plannedBase, cur)} قبل الاحتياطي`}
        action={bundle.event.type === "trip" && (
          <Button size="sm" variant="secondary" onClick={autoAllocate} disabled={totals.plannedBase <= 0}>
            توزيع مقترح
          </Button>
        )}
      >
        تقسيم الميزانية على التصنيفات
      </SectionTitle>
      <div className="space-y-2">
        {bundle.categories.map((c) => {
          const b = breakdown.find((x) => x.key === c.key)!;
          const used = c.allocatedAmount > 0 ? Math.min(100, (b.planned / c.allocatedAmount) * 100) : 0;
          return (
            <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-3">
              <div>
                <p className="text-sm font-semibold">
                  <span className="text-saffron-500"><Glyph e={CATEGORY_ICONS[c.key] ?? "▦"} size={16} /></span> {c.name}
                </p>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sand-100">
                  <div className={cx("h-full rounded-full", b.planned > c.allocatedAmount && c.allocatedAmount > 0 ? "bg-over-600" : "bg-teal-600")} style={{ width: `${used}%` }} />
                </div>
                <p className="mt-0.5 text-2xs text-ink-500">مخطط في البنود <span className="num">{formatMoney(b.planned, cur)}</span></p>
              </div>
              <AmountInput precision={Math.log10(money(cur).scale)}
                ariaLabel={`المخصص لـ ${c.name}`}
                value={c.allocatedAmount}
                onCommit={(v) => onChange(bundle.categories.map((x) => (x.id === c.id ? { ...x, allocatedAmount: v ?? 0 } : x)))}
                className="h-9"
              />
            </div>
          );
        })}
      </div>
      <p className={cx("mt-3 text-xs font-semibold", Math.abs(diff) < 0.01 ? "text-save-600" : diff > 0 ? "text-ink-500" : "text-over-600")}>
        {Math.abs(diff) < 0.01
          ? "✓ التوزيع مطابق للميزانية الكلية"
          : diff > 0
            ? `غير موزّع: ${formatMoney(diff, cur)}`
            : `التوزيع يتجاوز الميزانية بـ ${formatMoney(-diff, cur)}`}
      </p>
      {totals.plannedBase > 0 && itemsPlanned > 0 && (
        <p className="mt-1 text-xs text-ink-500">
          مخطط في البنود {formatMoney(itemsPlanned, cur)} · {openToPlan >= 0 ? `باقي للتخطيط ${formatMoney(openToPlan, cur)}` : `البنود تتجاوز الميزانية بـ ${formatMoney(-openToPlan, cur)}`}
        </p>
      )}
      {unmatched.length > 0 && (
        <Button size="sm" variant="secondary" className="mt-3 w-full" onClick={matchItems}>
          خصّص لـ {unmatched.length === 1 ? `«${t(unmatched[0].name)}»` : `${unmatched.length} تصنيفات`} قدر المخطط في بنودها
        </Button>
      )}
    </Card>
  );
}
