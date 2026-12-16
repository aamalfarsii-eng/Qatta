"use client";

import type { BudgetCategory, EventBundle } from "@/types/budget";
import { CATEGORY_ICONS } from "@/types/budget";
import { computeCategoryBreakdown, computeTotals, money, suggestAllocations } from "@/lib/accounting";
import { formatMoney } from "@/lib/format";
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

  const autoAllocate = () => {
    const s = suggestAllocations(totals.plannedBase,undefined,cur);
    onChange(bundle.categories.map((c) => ({ ...c, allocatedAmount: s[c.key] })));
  };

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
            <div key={c.id} className="grid grid-cols-[1fr_8rem] items-center gap-3">
              <div>
                <p className="text-sm font-semibold">
                  <span className="text-saffron-500"><Glyph e={CATEGORY_ICONS[c.key] ?? "▦"} size={16} /></span> {c.name}
                </p>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sand-100">
                  <div className={cx("h-full rounded-full", b.planned > c.allocatedAmount && c.allocatedAmount > 0 ? "bg-over-600" : "bg-teal-600")} style={{ width: `${used}%` }} />
                </div>
                <p className="num mt-0.5 text-2xs text-ink-500">مخطط في البنود {formatMoney(b.planned, cur)}</p>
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
    </Card>
  );
}
