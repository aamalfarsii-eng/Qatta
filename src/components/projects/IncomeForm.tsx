"use client";

import { useRef, useState } from "react";
import type { BudgetEvent, ExpenseItem, Participant } from "@/types/budget";
import { currencyDecimals } from "@/lib/accounting";
import { createItem } from "@/lib/factory";
import { INCOME_KEY } from "@/lib/income";
import { nowIso } from "@/lib/ids";
import { AmountInput, Button, Field, Select, TextInput, Toggle, canAutoFocus } from "../ui";

/** سجل دخل للمشروع القائم: إيجار، مبيعات، دفعة عميل… بعملة المشروع */
export function IncomeForm({ event, participants, meId, initial, date, amount: typed, title: typedTitle, from: typedFrom, onSave, onDelete }: {
  event: BudgetEvent;
  participants: Participant[];
  meId?: string | null;
  initial?: ExpenseItem;
  date?: string;
  /** مبلغ كُتب في ورقة الإضافة */
  amount?: number | null;
  /** من رسالة بنك أو من الوصف في ورقة الإضافة */
  title?: string;
  from?: string;
  onSave: (item: ExpenseItem) => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? typedTitle ?? "");
  const [amount, setAmount] = useState<number | null>(initial ? initial.actualAmount ?? initial.plannedAmount : typed ?? null);
  const [received, setReceived] = useState(initial ? initial.actualAmount != null : true);
  const [on, setOn] = useState(initial?.dueDate ?? date ?? "");
  const [from, setFrom] = useState(initial?.vendor ?? typedFrom ?? "");
  const [by, setBy] = useState(initial ? initial.paidByParticipantId ?? "" : meId ?? "");
  const [recurring, setRecurring] = useState(!!initial?.recurring);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [error, setError] = useState(false);
  // المستلم يهم فقط لو فيه شريك له حصة
  const people = participants.filter((p) => !p.removedAt || p.id === by);
  const partners = people.filter((p) => p.weight > 0).length > 1;

  // ضغطتين سريعة على الحفظ ما تضيف الدخل مرتين
  const sent = useRef(false);
  const save = () => {
    if (!(amount && amount > 0)) return setError(true);
    if (sent.current) return;
    sent.current = true;
    const base = initial ?? createItem(event, { title: title || "دخل", categoryKey: INCOME_KEY });
    onSave({
      ...base,
      title: title.trim() || "دخل",
      vendor: from.trim() || null,
      status: received ? "paid" : "planned",
      plannedAmount: received && initial?.actualAmount == null && initial?.plannedAmount ? initial.plannedAmount : amount,
      actualAmount: received ? amount : null,
      paidByParticipantId: by || null,
      dueDate: on || base.dueDate,
      recurring,
      notes: notes.trim() || null,
      updatedAt: nowIso(),
    });
  };

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Field label="وش الدخل؟">
        <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: إيجار، مبيعات، دفعة عميل" autoFocus={!initial && canAutoFocus()} enterKeyHint="next" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`المبلغ (${event.baseCurrency})`} error={error ? "أدخل مبلغًا أكبر من صفر" : null} errorId="income-amount">
          <AmountInput precision={currencyDecimals(event.baseCurrency)} value={amount} nullable placeholder="0" className="h-12 text-xl font-bold" onCommit={(v) => { setAmount(v == null ? null : Math.abs(v)); setError(false); }} />
        </Field>
        <Field label="التاريخ">
          <TextInput type="date" className="h-12" value={on} onChange={(e) => setOn(e.target.value)} />
        </Field>
      </div>
      <Toggle checked={received} onChange={setReceived} label="استلمت المبلغ" hint="غير المستلم لا يدخل في الصافي" />
      <Toggle checked={recurring} onChange={setRecurring} label="يتكرر كل شهر" hint="نقترحه عليك كل شهر جديد" />
      {partners && (
        <Field label="من استلمه؟" hint="يدخل في التسوية، ولكل شريك نصيبه حسب حصته">
          <Select value={by} onChange={(e) => setBy(e.target.value)}>
            <option value="">حساب المشروع، بدون تسوية</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
          </Select>
        </Field>
      )}
      <Field label="من مين؟ (اختياري)">
        <TextInput value={from} onChange={(e) => setFrom(e.target.value)} placeholder="مثال: المستأجر أو العميل" />
      </Field>
      <Field label="ملاحظات">
        <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <Button type="submit" size="lg" className="w-full">{initial ? "حفظ التعديل" : "إضافة الدخل"}</Button>
      {onDelete && <Button type="button" variant="danger" className="w-full" onClick={onDelete}>حذف</Button>}
    </form>
  );
}
