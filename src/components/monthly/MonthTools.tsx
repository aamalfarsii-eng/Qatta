"use client";

import { Mascot } from "@/components/art/Mascot";
import { useState } from "react";
import type { EventBundle, QattaMonth } from "@/types/budget";
import { invalidSettlementItems, computeTransfers, isQattaItem } from "@/lib/accounting";
import { formatDate, formatMoney } from "@/lib/format";
import { formatMonth, monthStatusLabel, monthView, monthsOf, nextMonthKey, recurringSuggestions, type RecurringSuggestion } from "@/lib/monthly";
import { AmountInput, Button, cx } from "../ui";
import { Icon } from "../Icon";

/** هل سُوّي الشهر؟ فيه مدفوعات ولا تحويلات متبقية */
export function monthSettled(bundle: EventBundle, key: string): boolean {
  const view = monthView(bundle, key);
  return !invalidSettlementItems(view).length && view.items.some(isQattaItem) && computeTransfers(view).length === 0;
}

/** شريط الشهور: كل شهر بحالته، وزر بدء الشهر الجديد */
export function MonthBar({
  bundle,
  selected,
  onSelect,
  onStartNext,
}: {
  bundle: EventBundle;
  selected: string;
  onSelect: (key: string) => void;
  onStartNext?: () => void;
}) {
  const months = monthsOf(bundle);
  return (
    <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist" aria-label="شهور المصروف المشترك">
      {months.map((m) => {
        const label = monthStatusLabel(m, monthSettled(bundle, m.key));
        const active = m.key === selected;
        return (
          <button
            key={m.key}
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(m.key)}
            className={cx(
              "press shrink-0 rounded-2xl border px-3.5 py-2 text-right",
              active ? "border-transparent btn-primary" : "border-sand-200 bg-surface/70 text-ink-900",
              !active && m.status === "closed" && "is-done",
            )}
          >
            <span className="block text-sm font-bold">{formatMonth(m.key)}</span>
            <span className={cx("block text-xs", active ? "opacity-80" : m.status === "closed" ? "text-ink-500" : label === "مُسوّى" ? "text-save-600" : "text-saffron-800")}>
              {m.status === "closed" ? <><Icon name="lock" size={12} /> </> : null}
              {label}
            </span>
          </button>
        );
      })}
      {onStartNext && (
        <button
          onClick={onStartNext}
          className="press shrink-0 rounded-2xl border border-dashed border-teal-600/40 px-3.5 py-2 text-sm font-bold text-teal-700"
        >
          + ابدأ {formatMonth(nextMonthKey(months[months.length - 1].key))}
        </button>
      )}
    </div>
  );
}

/** حالة الشهر المختار: إقفاله أو إعادة فتحه مع تسجيل من ومتى */
export function MonthStatus({
  month,
  settled,
  pending,
  onClose,
  onReopen,
}: {
  month: QattaMonth;
  settled: boolean;
  pending: number;
  /** فارغ = مشاهدة فقط، بلا أزرار إقفال أو فتح */
  onClose?: () => void;
  onReopen?: () => void;
}) {
  if (month.status === "closed") {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-sand-100 px-4 py-3 text-xs text-ink-700">
        <span>
          <Icon name="lock" size={14} /> أقفل {month.closedBy ?? "—"} الشهر {month.closedAt ? `في ${formatDate(month.closedAt)}` : ""}. لا يمكن تعديله إلا بعد إعادة فتحه.
        </span>
        {onReopen && (
          <Button size="sm" variant="secondary" onClick={onReopen}>
            إعادة فتح
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-sand-50 px-4 py-3 text-xs text-ink-700">
      <span>
        {settled ? "✅ حسابات الشهر مصفّاة، تقدر تقفله." : pending ? `باقي ${pending} تحويل. لو أقفلته الآن ينتقل الباقي للشهر التالي كرصيد سابق.` : "سجّل مصاريف الشهر، وبعد التسوية أقفله."}
        {month.reopenedBy && ` (أعاد فتحه ${month.reopenedBy} في ${formatDate(month.reopenedAt ?? null)})`}
      </span>
      {onClose && (
        <Button size="sm" variant={settled ? "primary" : "secondary"} onClick={onClose}>
          إقفال الشهر
        </Button>
      )}
    </div>
  );
}

/** بدء الشهر الجديد: الأشخاص ينتقلون تلقائياً، والبنود المكررة تُقترح بمبالغها */
export function StartMonthForm({ bundle, onStart }: { bundle: EventBundle; onStart: (picks: RecurringSuggestion[]) => void }) {
  const suggestions = recurringSuggestions(bundle);
  const months = monthsOf(bundle);
  const next = nextMonthKey(months[months.length - 1].key);
  const [picked, setPicked] = useState<Record<string, number | null>>(() => Object.fromEntries(suggestions.map((s) => [s.item.id, s.amount])));
  const cur = bundle.event.baseCurrency;

  return (
    <div className="space-y-4">
      <Mascot mood="hello" size={140} className="mx-auto block" />
      <p className="text-sm text-ink-700">
        يبدأ <b>{formatMonth(next)}</b> بنفس المشاركين. {suggestions.length ? "هذه البنود المتكررة من الشهر الماضي، عدّل مبالغها أو ألغِ ما لا تحتاجه:" : "لا توجد بنود متكررة بعد. علّم أي بند بـ«يتكرر كل شهر» ليُقترح هنا."}
      </p>
      {suggestions.length > 0 && (
        <ul className="divide-y divide-sand-100 rounded-2xl border border-sand-200">
          {suggestions.map(({ item }) => {
            const on = item.id in picked;
            return (
              <li key={item.id} className="flex items-center gap-3 px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={on}
                  aria-label={item.title}
                  onChange={(e) => {
                    const nextPicked = { ...picked };
                    if (e.target.checked) nextPicked[item.id] = item.actualAmount ?? item.plannedAmount;
                    else delete nextPicked[item.id];
                    setPicked(nextPicked);
                  }}
                  className="h-5 w-5 shrink-0 accent-teal-700"
                />
                <span className={cx("min-w-0 flex-1 truncate text-sm font-semibold", !on && "text-ink-500 line-through")}>{item.title}</span>
                <AmountInput
                  value={on ? picked[item.id] : null}
                  disabled={!on}
                  ariaLabel={`مبلغ ${item.title}`}
                  onCommit={(v) => setPicked({ ...picked, [item.id]: v })}
                  nullable
                  className="h-9 w-28"
                />
              </li>
            );
          })}
        </ul>
      )}
      {suggestions.length > 0 && (
        <p className="text-xs text-ink-500">
          الإجمالي المقترح{" "}
          <b className="num text-ink-900">{formatMoney(Object.values(picked).reduce<number>((a, v) => a + (v ?? 0), 0), cur)}</b>. تُضاف كبنود غير مدفوعة، وتعلّمها مدفوعة لما تُدفع.
        </p>
      )}
      <Button
        size="lg"
        className="h-14 w-full text-lg"
        onClick={() => onStart(suggestions.filter((s) => s.item.id in picked).map((s) => ({ item: s.item, amount: picked[s.item.id] ?? 0 })))}
      >
        ابدأ {formatMonth(next)}
      </Button>
    </div>
  );
}

