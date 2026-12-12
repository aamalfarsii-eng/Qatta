"use client";

import { useState } from "react";
import type { CategoryKey, EventBundle, ExpenseItem, ItemStatus } from "@/types/budget";
import { CATEGORY_ICONS, STATUS_LABELS } from "@/types/budget";
import { computeCategoryBreakdown, computeItemSplits, itemActualBase, itemPlannedBase, toggleExclusion } from "@/lib/accounting";
import { formatDate, formatMoney } from "@/lib/format";
import { ArtShell } from "../art/SeaArt";
import { AmountInput, Badge, Button, Card, EmptyState, cx } from "../ui";

const NEXT_STATUS: Record<ItemStatus, ItemStatus> = { planned: "booked", booked: "paid", paid: "planned" };
const STATUS_TONE: Record<ItemStatus, "neutral" | "saffron" | "save"> = { planned: "neutral", booked: "saffron", paid: "save" };

export function BudgetLedger({
  bundle,
  readOnly = false,
  onUpdateItem,
  onEditItem,
  onAddItem,
}: {
  bundle: EventBundle;
  readOnly?: boolean;
  onUpdateItem?: (item: ExpenseItem) => void;
  onEditItem?: (item: ExpenseItem) => void;
  onAddItem?: (categoryKey: CategoryKey) => void;
}) {
  const { event, items } = bundle;
  const cur = event.baseCurrency;
  const breakdown = computeCategoryBreakdown(bundle);
  const [expanded, setExpanded] = useState<string | null>(null);

  if (items.length === 0) {
    return (
      <EmptyState art={<ArtShell />} title="لا توجد بنود بعد">
        {readOnly ? "لم يُضف أي مصروف حتى الآن." : "أضف بندًا مخططًا أو سجّل مصروفًا فعليًا."}
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      {breakdown.map((b) => {
        const { key } = b;
        const catItems = items.filter((i) => i.categoryKey === key);
        if (catItems.length === 0) return null;
        const allocOver = event.budgetMode === "top_down" && b.allocated > 0 && b.planned > b.allocated;
        return (
          <Card key={key} className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-sand-100 bg-sand-50 px-4 py-2.5">
              <p className="font-bold">
                <span className="me-1.5">{CATEGORY_ICONS[key] ?? "▦"}</span>
                {b.name}
              </p>
              <div className="text-left text-xs">
                <span className="num font-bold">{formatMoney(b.actual, cur)}</span>
                <span className="text-ink-500"> / </span>
                <span className="num text-ink-500">{formatMoney(b.planned, cur)}</span>
                {event.budgetMode === "top_down" && b.allocated > 0 && (
                  <span className={cx("num ms-2", allocOver ? "text-over-600" : "text-ink-500")}>(مخصص {formatMoney(b.allocated, cur)})</span>
                )}
              </div>
            </div>
            <ul className="divide-y divide-sand-100">
              {catItems.map((item) => (
                <LedgerRow
                  key={item.id}
                  bundle={bundle}
                  item={item}
                  readOnly={readOnly}
                  expanded={expanded === item.id}
                  onToggleExpand={() => setExpanded(expanded === item.id ? null : item.id)}
                  onUpdate={onUpdateItem}
                  onEdit={onEditItem}
                />
              ))}
            </ul>
            {!readOnly && onAddItem && (
              <button onClick={() => onAddItem(key)} className="w-full border-t border-sand-100 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-50">
                + بند في {b.name}
              </button>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function LedgerRow({
  bundle,
  item,
  readOnly,
  expanded,
  onToggleExpand,
  onUpdate,
  onEdit,
}: {
  bundle: EventBundle;
  item: ExpenseItem;
  readOnly: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onUpdate?: (item: ExpenseItem) => void;
  onEdit?: (item: ExpenseItem) => void;
}) {
  const { event, participants } = bundle;
  const cur = event.baseCurrency;
  const foreign = item.currency !== cur;
  const plannedBase = itemPlannedBase(item);
  const actualBase = itemActualBase(item);
  const itemVar = actualBase == null ? null : actualBase - plannedBase;
  const phase = bundle.event.phases?.find((entry) => entry.id === item.phaseId);
  const payer = participants.find((p) => p.id === item.paidByParticipantId);
  const excludedCount = item.excludedParticipantIds.filter((id) => participants.some((p) => p.id === id)).length;
  const today = new Date().toISOString().slice(0, 10);
  const overdue = item.status !== "paid" && !!item.dueDate && item.dueDate < today;
  const update = (patch: Partial<ExpenseItem>) => onUpdate?.({ ...item, ...patch, updatedAt: new Date().toISOString() });

  return (
    <li className="px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <button className="min-w-0 flex-1 text-right" onClick={onToggleExpand} aria-expanded={expanded}>
          <p className="truncate text-sm font-semibold">{item.title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-500">
            {item.vendor && <span>{item.vendor}</span>}
            {phase && <span>· {phase.title}</span>}
            {payer && <span>· دفعها {payer.displayName}</span>}
            {item.dueDate && <span className={overdue ? "font-bold text-over-600" : ""}>· استحقاق {formatDate(item.dueDate)}</span>}
            {excludedCount > 0 && <span>· مستبعد {excludedCount}</span>}
            {foreign && <span className="num">· 1 {item.currency} = {item.exchangeRate} {cur}</span>}
          </p>
        </button>
        <button
          disabled={readOnly}
          onClick={() => {
            const next = NEXT_STATUS[item.status];
            if (next === "paid" && item.actualAmount == null && onEdit) {
              onEdit({ ...item, status: next, actualAmount: item.plannedAmount });
              return;
            }
            update({ status: next, ...(next === "paid" && item.actualAmount == null ? { actualAmount: item.plannedAmount } : {}) });
          }}
          title={readOnly ? undefined : "اضغط لتغيير الحالة"}
        >
          <Badge tone={STATUS_TONE[item.status]}>{STATUS_LABELS[item.status]}</Badge>
        </button>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <div>
          <p className="mb-0.5 text-[10px] font-semibold text-ink-500">المخطط ({item.currency})</p>
          {readOnly ? (
            <p className="num text-sm">{formatMoney(item.plannedAmount, item.currency)}</p>
          ) : (
            <AmountInput ariaLabel="التكلفة المخططة" value={item.plannedAmount} onCommit={(v) => update({ plannedAmount: v ?? 0 })} className="h-9" />
          )}
          {foreign && <p className="num mt-0.5 text-[10px] text-ink-500">≈ {formatMoney(plannedBase, cur)}</p>}
        </div>
        <div>
          <p className="mb-0.5 text-[10px] font-semibold text-ink-500">الفعلي ({item.currency})</p>
          {readOnly || onEdit ? (
            <p className="num text-sm font-bold">{item.actualAmount == null ? "—" : formatMoney(item.actualAmount, item.currency)}</p>
          ) : (
            <AmountInput
              ariaLabel="التكلفة الفعلية"
              value={item.actualAmount}
              nullable
              placeholder="—"
              onCommit={(v) => update({ actualAmount: v, ...(v != null && item.status === "planned" ? { status: v >= item.plannedAmount ? ("paid" as const) : ("booked" as const) } : {}) })}
              className="h-9"
            />
          )}
          {!readOnly && onEdit && <button type="button" className="text-xs font-semibold text-teal-700 underline underline-offset-4" onClick={() => onEdit(item)}>تعديل المبلغ والدافع</button>}
          {itemVar != null && Math.abs(itemVar) > 0.004 && (
            <p className={cx("num mt-0.5 text-[10px] font-semibold", itemVar > 0 ? "text-over-600" : "text-save-600")}>
              {itemVar > 0 ? "▲ +" : "▼ "}
              {formatMoney(itemVar, cur)}
            </p>
          )}
        </div>
      </div>

      {expanded && (
        <div className="mt-3 rounded-xl bg-sand-50 p-3">
          <p className="mb-2 text-[11px] font-semibold text-ink-700">التوزيع على المشاركين {readOnly ? "" : "— اضغط للاستبعاد أو الإشراك"}</p>
          <div className="flex flex-wrap gap-1.5">
            {computeItemSplits(item, participants, item.actualAmount != null ? "actual" : "planned").map((s) => {
              const p = participants.find((x) => x.id === s.participantId)!;
              return (
                <button
                  key={s.participantId}
                  disabled={readOnly}
                  onClick={() => onUpdate?.(toggleExclusion(item, s.participantId))}
                  className={cx(
                    "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition",
                    s.included ? "border-teal-600 bg-surface text-teal-900" : "border-sand-200 bg-sand-100 text-ink-500 line-through",
                  )}
                >
                  {p.displayName} {s.included && <span className="num opacity-70">{formatMoney(s.amountBase, cur)}</span>}
                </button>
              );
            })}
          </div>
          {item.notes && <p className="mt-2 text-[11px] text-ink-500">📝 {item.notes}</p>}
          {!readOnly && onEdit && (
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => onEdit(item)}>
              تعديل كامل البند
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
