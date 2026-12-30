"use client";
import { Mascot } from "@/components/art/Mascot";
import {digitsFor} from "@/lib/receiptReview";

import { useState, type ReactNode } from "react";
import type { CategoryKey, EventBundle, ExpenseItem, ItemStatus } from "@/types/budget";
import { CATEGORY_ICONS, STATUS_LABELS } from "@/types/budget";
import { computeCategoryBreakdown, computeItemSplits, itemActualBase, itemPlannedBase, toggleExclusion } from "@/lib/accounting";
import { formatDate, formatMoney } from "@/lib/format";
import { readEntry, refundPlan, signedAmount } from "@/lib/itemEntry";
import { AmountInput, Badge, Button, Card, DeleteIcon, EmptyState, Field, Select, Sheet, cx } from "../ui";
import { Glyph, Icon } from "../Icon";

const NEXT_STATUS: Record<ItemStatus, ItemStatus> = { planned: "booked", booked: "paid", paid: "planned" };
const STATUS_TONE: Record<ItemStatus, "neutral" | "saffron" | "save"> = { planned: "neutral", booked: "saffron", paid: "save" };

export function BudgetLedger({
  bundle,
  readOnly = false,
  onUpdateItem,
  onEditItem,
  onDeleteItem,
  onAddItem,
  meParticipantId,
  onComment,
  onSaveBill,
}: {
  bundle: EventBundle;
  readOnly?: boolean;
  /** حفظ البند كفاتورة في «فواتيري» (للضمان والأرشيف) */
  onSaveBill?: (item: ExpenseItem) => void;
  onUpdateItem?: (item: ExpenseItem) => void;
  onEditItem?: (item: ExpenseItem) => void;
  /** حذف البند من سطره بعد التأكيد */
  onDeleteItem?: (item: ExpenseItem) => void;
  onAddItem?: (categoryKey: CategoryKey) => void;
  /** مشارك المستخدم الحالي: الدافع الافتراضي في «تم الدفع» */
  meParticipantId?: string | null;
  /** فتح تعليقات البند (داخل الحساب فقط، لا في صفحة المشاركة) */
  onComment?: (item: ExpenseItem) => void;
}) {
  const { event, items } = bundle;
  const cur = event.baseCurrency;
  const breakdown = computeCategoryBreakdown(bundle);
  const [expanded, setExpanded] = useState<string | null>(null);
  // «تم الدفع» و«تعديل المبلغ والدافع»: نفس الورقة في كل البنود وكل الأحداث
  const [paying, setPaying] = useState<ExpenseItem | null>(null);

  if (items.length === 0) {
    return (
      <EmptyState art={<Mascot mood="hello" size={140} className="mx-auto" />} title="لا توجد بنود بعد">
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
              <p className="font-semibold">
                <span className="me-1.5 text-saffron-500"><Glyph e={CATEGORY_ICONS[key] ?? "▦"} size={17} /></span>
                {b.name}
              </p>
              <div className="text-left text-xs">
                <span className={cx("num font-medium", b.actual > 0.0004 && (b.actual > b.planned + 0.0004 ? "n-down" : "n-up"))}>{formatMoney(b.actual, cur)}</span>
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
                  onDelete={readOnly ? undefined : onDeleteItem}
                  onPay={onUpdateItem ? setPaying : undefined}
                  onComment={onComment}
                  onSaveBill={onSaveBill}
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

      <Sheet open={!!paying} onClose={() => setPaying(null)} title={paying?.actualAmount != null ? "تعديل المبلغ والدافع" : "سجّل الدفع"}>
        {paying && onUpdateItem && (
          <PayForm
            key={paying.id}
            item={paying}
            bundle={bundle}
            meParticipantId={meParticipantId}
            onSave={(next) => {
              onUpdateItem(next);
              setPaying(null);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

/** ورقة الدفع: المبلغ نفسه جاهز (الفعلي أو المخطط)، ويُعدّل هو والدافع، فيتحدث في كل مكان */
function PayForm({
  item,
  bundle,
  meParticipantId,
  onSave,
}: {
  item: ExpenseItem;
  bundle: EventBundle;
  meParticipantId?: string | null;
  onSave: (item: ExpenseItem) => void;
}) {
  const participants = bundle.participants;
  const wasPaid = item.actualAmount != null;
  const entry = readEntry(item.actualAmount ?? item.plannedAmount);
  const refund = entry.refund;
  const [amount, setAmount] = useState<number | null>(entry.amount);
  const defaultPayer =
    item.paidByParticipantId ??
    (meParticipantId && participants.some((p) => p.id === meParticipantId) ? meParticipantId : participants.length === 1 ? participants[0].id : "");
  const [payer, setPayer] = useState<string>(defaultPayer ?? "");
  const stamp = () => new Date().toISOString();
  const valid = amount != null && amount > 0 && (participants.length === 0 || !!payer);

  return (
    <div className="space-y-4">
      <p className="font-semibold">{item.title}</p>
      <Field
        label={refund ? `المبلغ المسترجع (${item.currency})` : `المبلغ المدفوع (${item.currency})`}
        hint={refund ? "اكتبه بدون علامة ناقص. يُخصم من إجمالي المصروف." : item.plannedAmount > 0 && amount !== item.plannedAmount ? `المخطط ${formatMoney(item.plannedAmount, item.currency)}، والفرق يظهر في الميزانية.` : "نفس المبلغ المخطط. عدّله إذا اختلف."}
      >
        <AmountInput precision={digitsFor(item.currency)} value={amount} onCommit={setAmount} nullable ariaLabel={refund ? "المبلغ المسترجع" : "المبلغ المدفوع"} className="h-12 text-lg" />
      </Field>
      {participants.length > 0 && (
        <Field label={refund ? "مين استلم المبلغ؟" : "مين دفع؟"} hint={refund ? "المبلغ والمستلم يتحدثان في القطة والأرصدة عند الكل." : "المبلغ والدافع يتحدثان في القطة والأرصدة عند الكل."}>
          <Select value={payer} onChange={(e) => setPayer(e.target.value)} aria-label={refund ? "مين استلم المبلغ" : "مين دفع"}>
            <option value="">اختر</option>
            {participants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Button
        size="lg"
        className="w-full"
        disabled={!valid}
        onClick={() =>
          onSave({
            ...item,
            actualAmount: amount == null ? null : signedAmount(amount, refund),
            status: "paid",
            paidByParticipantId: payer || null,
            // بند بلا خطة: المدفوع يصير هو المخطط حتى لا يظهر فرق وهمي
            plannedAmount: refund ? refundPlan(item.plannedAmount, null) : item.plannedAmount > 0 ? item.plannedAmount : amount ?? 0,
            updatedAt: stamp(),
          })
        }
      >
        {wasPaid ? "حفظ التعديل" : "حفظ الدفع"}
      </Button>
      {wasPaid && (
        <button
          type="button"
          className="w-full text-center text-xs font-semibold text-ink-500 hover:text-over-600"
          onClick={() => onSave({ ...item, actualAmount: null, status: "planned", paidByParticipantId: null, updatedAt: stamp() })}
        >
          إلغاء الدفع (يرجع البند مخططاً)
        </button>
      )}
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
  onDelete,
  onPay,
  onComment,
  onSaveBill,
}: {
  bundle: EventBundle;
  onSaveBill?: (item: ExpenseItem) => void;
  item: ExpenseItem;
  readOnly: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onUpdate?: (item: ExpenseItem) => void;
  onEdit?: (item: ExpenseItem) => void;
  onDelete?: (item: ExpenseItem) => void;
  onPay?: (item: ExpenseItem) => void;
  onComment?: (item: ExpenseItem) => void;
}) {
  const { event, participants } = bundle;
  const cur = event.baseCurrency;
  const foreign = item.currency !== cur;
  const plannedBase = itemPlannedBase(item,cur);
  const actualBase = itemActualBase(item,cur);
  const itemVar = actualBase == null ? null : actualBase - plannedBase;
  const phase = bundle.event.phases?.find((entry) => entry.id === item.phaseId);
  const payer = participants.find((p) => p.id === item.paidByParticipantId);
  const excludedCount = item.excludedParticipantIds.filter((id) => participants.some((p) => p.id === id)).length;
  const today = new Date().toISOString().slice(0, 10);
  const overdue = item.status !== "paid" && !!item.dueDate && item.dueDate < today;
  const update = (patch: Partial<ExpenseItem>) => onUpdate?.({ ...item, ...patch, updatedAt: new Date().toISOString() });

  return (
    <li data-item={item.id} className={cx("px-4 py-3", item.status === "paid" && !expanded && "is-done")}>
      <div className="flex items-start justify-between gap-2">
        <button className="min-h-11 min-w-0 flex-1 text-start" onClick={onToggleExpand} aria-expanded={expanded}>
          <p className="truncate text-sm font-medium">{item.title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-500">
            {item.vendor && <span>{item.vendor}</span>}
            {phase && <span>· {phase.title}</span>}
            {payer && item.actualAmount == null && <span>· الدافع: {payer.displayName}</span>}
            {item.dueDate && <span className={overdue ? "font-medium text-over-600" : ""}>· استحقاق {formatDate(item.dueDate)}</span>}
            {excludedCount > 0 && <span>· مستبعد {excludedCount}</span>}
            {foreign && <span className="num">· 1 {item.currency} = {item.exchangeRate} {cur}</span>}
          </p>
        </button>
        <button
          className="min-h-11 min-w-11"
          disabled={readOnly}
          onClick={() => {
            const next = NEXT_STATUS[item.status];
            if (next === "paid" && item.actualAmount == null && onPay) {
              onPay(item);
              return;
            }
            update({ status: next, ...(next === "paid" && item.actualAmount == null ? { actualAmount: item.plannedAmount } : {}) });
          }}
          title={readOnly ? undefined : "اضغط لتغيير الحالة"}
        >
          <Badge key={item.status} tone={STATUS_TONE[item.status]} className="pop-in">{STATUS_LABELS[item.status]}</Badge>
        </button>
        {onDelete && <DeleteIcon name={item.title} onClick={() => onDelete(item)} className="-me-2 -ms-2" />}
      </div>

      {readOnly || onPay ? (
        <div className="mt-2.5 flex items-stretch gap-3">
          <div className="flex shrink-0 flex-col justify-center text-start">
            <p className="text-2xs text-ink-500">المخطط</p>
            <p className="num text-sm text-ink-700">{formatMoney(item.plannedAmount, item.currency)}</p>
            {foreign && <p className="num text-2xs text-ink-500">≈ {formatMoney(plannedBase, cur)}</p>}
          </div>
          {item.actualAmount == null ? (
            readOnly ? (
              <div className="flex flex-1 items-center rounded-2xl border border-dashed border-sand-200 px-3 py-2 text-xs text-ink-500">لم يُدفع بعد</div>
            ) : (
              <button
                type="button"
                className="press flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-sand-200 bg-surface px-3 py-2 text-sm font-semibold text-teal-800 shadow-sm"
                onClick={() => onPay?.(item)}
              >
                <Icon name="plus" size={14} /> سجّل الدفع
              </button>
            )
          ) : (
            <PaidBox
              as={readOnly ? "div" : "button"}
              onClick={readOnly ? undefined : () => onPay?.(item)}
              label={item.actualAmount < 0 ? (payer ? `المستلم: ${payer.displayName}` : "مسترجع") : payer ? `الدافع: ${payer.displayName}` : "المدفوع"}
            >
              <span className={cx("num text-sm font-medium", itemVar != null && (itemVar > 0.0004 ? "n-down" : "n-up"))}>{formatMoney(item.actualAmount, item.currency)}</span>
              {itemVar != null && Math.abs(itemVar) > 0.0004 && (
                <span className={cx("num text-2xs", itemVar > 0 ? "n-down" : "n-up")}>
                  {itemVar > 0 ? "▲ +" : "▼ "}
                  {formatMoney(itemVar, cur)}
                </span>
              )}
            </PaidBox>
          )}
        </div>
      ) : (
        <div className="mt-2 grid grid-cols-2 gap-3">
          <div>
            <p className="mb-0.5 text-2xs text-ink-500">المخطط ({item.currency})</p>
            <AmountInput precision={digitsFor(item.currency)} ariaLabel="التكلفة المخططة" value={item.plannedAmount} onCommit={(v) => update({ plannedAmount: v ?? 0 })} className="h-9" />
            {foreign && <p className="num mt-0.5 text-2xs text-ink-500">≈ {formatMoney(plannedBase, cur)}</p>}
          </div>
          <div>
            <p className="mb-0.5 text-2xs text-ink-500">الفعلي ({item.currency})</p>
            <AmountInput precision={digitsFor(item.currency)}
              ariaLabel="التكلفة الفعلية"
              value={item.actualAmount}
              nullable
              placeholder="—"
              onCommit={(v) => update({ actualAmount: v, ...(v != null && item.status === "planned" ? { status: v < 0 || v >= item.plannedAmount ? ("paid" as const) : ("booked" as const) } : {}) })}
              className="h-9"
            />
          </div>
        </div>
      )}

      {expanded && (
        <div className="mt-3 rounded-xl bg-sand-50 p-3">
          <p className="mb-2 text-xs font-semibold text-ink-700">التوزيع على المشاركين {readOnly ? "" : "— اضغط للاستبعاد أو الإشراك"}</p>
          <div className="flex flex-wrap gap-1.5">
            {computeItemSplits(item, participants, item.actualAmount != null ? "actual" : "planned",cur).map((s) => {
              const p = participants.find((x) => x.id === s.participantId)!;
              return (
                <button
                  key={s.participantId}
                  disabled={readOnly}
                  onClick={() => onUpdate?.(toggleExclusion(item, s.participantId))}
                  className={cx(
                    "rounded-full border px-2.5 py-1 text-xs font-semibold transition",
                    s.included ? "border-teal-600 bg-surface text-teal-900" : "border-sand-200 bg-sand-100 text-ink-500 line-through",
                  )}
                >
                  {p.displayName} {s.included && <span className="num opacity-70">{formatMoney(s.amountBase, cur)}</span>}
                </button>
              );
            })}
          </div>
          {item.notes && <p className="mt-2 text-xs text-ink-500"><Icon name="note" size={13} /> {item.notes}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {!readOnly && onEdit && (
              <Button size="sm" variant="secondary" onClick={() => onEdit(item)}>
                تعديل كامل البند
              </Button>
            )}
            {!readOnly && onSaveBill && (
              <Button size="sm" variant="ghost" onClick={() => onSaveBill(item)}>
                <Icon name="receipt" size={14} /> حفظ في فواتيري
              </Button>
            )}
            {onComment && (
              <Button size="sm" variant="ghost" onClick={() => onComment(item)}>
                <Icon name="chat" size={14} /> تعليقات
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function PaidBox({ as, onClick, label, children }: { as: "div" | "button"; onClick?: () => void; label: string; children: ReactNode }) {
  const inner = (
    <>
      <span className="min-w-0 text-start">
        <span className="block truncate text-2xs text-ink-500">{label}</span>
        <span className="flex flex-wrap items-baseline gap-x-2">{children}</span>
      </span>
      {as === "button" && (
        <span aria-hidden className="shrink-0 text-xs text-ink-500">
          ✎
        </span>
      )}
    </>
  );
  const cls = "flex min-w-0 flex-1 items-center justify-between gap-2 rounded-2xl border border-sand-200 bg-sand-50 px-3 py-2";
  return as === "button" ? (
    <button type="button" className={cx("press", cls)} onClick={onClick} aria-label={`تعديل المبلغ المدفوع والدافع، ${label}`}>
      {inner}
    </button>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

