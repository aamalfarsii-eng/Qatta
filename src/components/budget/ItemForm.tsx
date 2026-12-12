"use client";

import { useState } from "react";
import type { BudgetCategory, BudgetEvent, CategoryKey, ExpenseItem, ItemStatus, Participant } from "@/types/budget";
import { CATEGORY_ICONS, CATEGORY_KEYS, CATEGORY_LABELS, STATUS_LABELS, SUPPORTED_CURRENCIES } from "@/types/budget";
import { toBase } from "@/lib/accounting";
import { createItem, defaultRate } from "@/lib/factory";
import { formatMoney } from "@/lib/format";
import { AmountInput, Button, Field, Segmented, Select, TextInput, cx } from "../ui";

export type ItemDraft = Partial<ExpenseItem>;

export function ItemForm({
  event,
  participants,
  categories,
  canAssignPhase = true,
  initial,
  onSave,
  onDelete,
}: {
  event: BudgetEvent;
  participants: Participant[];
  categories?: BudgetCategory[];
  canAssignPhase?: boolean;
  initial?: ItemDraft;
  onSave: (item: ExpenseItem) => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [vendor, setVendor] = useState(initial?.vendor ?? "");
  const [categoryKey, setCategoryKey] = useState<CategoryKey>(initial?.categoryKey ?? categories?.[0]?.key ?? "transport");
  const [phaseId, setPhaseId] = useState(initial?.phaseId ?? "");
  const [status, setStatus] = useState<ItemStatus>(initial?.status ?? "planned");
  const [currency, setCurrency] = useState(initial?.currency ?? event.baseCurrency);
  const [rate, setRate] = useState<number | null>(initial?.exchangeRate ?? defaultRate(initial?.currency ?? event.baseCurrency, event.baseCurrency));
  const [planned, setPlanned] = useState<number | null>(initial?.plannedAmount ?? null);
  const [actual, setActual] = useState<number | null>(initial?.actualAmount ?? null);
  const [paidBy, setPaidBy] = useState<string>(initial?.paidByParticipantId ?? (participants.length === 1 ? participants[0].id : ""));
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [excluded, setExcluded] = useState<string[]>(initial?.excludedParticipantIds ?? []);

  const foreign = currency !== event.baseCurrency;
  const changeCurrency = (c: string) => {
    setCurrency(c);
    setRate(defaultRate(c, event.baseCurrency));
  };

  const save = () => {
    const base = initial?.id
      ? ({ ...(initial as ExpenseItem) } as ExpenseItem)
      : createItem(event, { title: title || "بند", categoryKey });
    onSave({
      ...base,
      title: title.trim() || categories?.find((category) => category.key === categoryKey)?.name || CATEGORY_LABELS[categoryKey] || "مصروف",
      ...(event.type === "project" ? { phaseId: phaseId || null } : {}),
      vendor: vendor.trim() || null,
      categoryKey,
      // دفعة جزئية تبقى «محجوز» حتى يكتمل المبلغ المخطط
      status: actual != null && status === "planned" ? (actual >= (planned ?? 0) ? "paid" : "booked") : status,
      currency,
      exchangeRate: foreign ? rate && rate > 0 ? rate : 1 : 1,
      plannedAmount: planned ?? 0,
      actualAmount: actual,
      paidByParticipantId: paidBy || null,
      dueDate: dueDate || null,
      notes: notes.trim() || null,
      excludedParticipantIds: excluded,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-4">
      {categories?.length ? (
        <Field label="البند الرئيسي">
          <Select value={categoryKey} onChange={(e) => setCategoryKey(e.target.value as CategoryKey)}>
            {categories.map((category) => <option key={category.id} value={category.key}>{category.name}</option>)}
          </Select>
        </Field>
      ) : <div className="grid grid-cols-5 gap-1.5">
        {CATEGORY_KEYS.map((k) => (
          <button
            key={k}
            onClick={() => setCategoryKey(k)}
            className={cx(
              "rounded-xl border px-1 py-2 text-center text-[10px] font-semibold leading-tight transition",
              categoryKey === k ? "border-teal-600 bg-teal-50 text-teal-900" : "border-sand-200 text-ink-700",
            )}
          >
            <span className="block text-lg">{CATEGORY_ICONS[k]}</span>
            {CATEGORY_LABELS[k]}
          </button>
        ))}
      </div>}
      {canAssignPhase && !!event.phases?.length && <Field label="المرحلة">
        <Select value={phaseId} onChange={(e) => setPhaseId(e.target.value)}>
          <option value="">بدون مرحلة</option>
          {event.phases.map((phase) => <option key={phase.id} value={phase.id}>{phase.title}</option>)}
        </Select>
      </Field>}

      <div className="grid grid-cols-2 gap-3">
        <Field label="اسم البند" className="col-span-2 sm:col-span-1">
          <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder={event.type === "trip" ? "مثال: تذاكر الرياض ← جنيف" : "مثال: دفعة المورد"} />
        </Field>
        <Field label="الجهة" className="col-span-2 sm:col-span-1">
          <TextInput value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="شركة طيران، فندق…" />
        </Field>
      </div>

      <Field group label="الحالة">
        <Segmented value={status} onChange={setStatus} options={(Object.keys(STATUS_LABELS) as ItemStatus[]).map((s) => ({ value: s, label: STATUS_LABELS[s] }))} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="العملة">
          <Select value={currency} onChange={(e) => changeCurrency(e.target.value)}>
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        {foreign ? (
          <Field label={`سعر الصرف (1 ${currency} = ? ${event.baseCurrency})`} hint="سعر وقت الدفع الفعلي">
            <AmountInput value={rate} onCommit={setRate} nullable />
          </Field>
        ) : (
          <Field label="تاريخ الاستحقاق">
            <TextInput type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        )}
        <Field label="التكلفة المخططة" hint={foreign && planned ? `≈ ${formatMoney(toBase(planned, rate ?? 1), event.baseCurrency)}` : undefined}>
          <AmountInput value={planned} onCommit={setPlanned} nullable placeholder="0" />
        </Field>
        <Field label="التكلفة الفعلية" hint={foreign && actual ? `≈ ${formatMoney(toBase(actual, rate ?? 1), event.baseCurrency)}` : "اتركها فارغة حتى الدفع"}>
          <AmountInput value={actual} onCommit={setActual} nullable placeholder="—" />
        </Field>
        {foreign && (
          <Field label="تاريخ الاستحقاق">
            <TextInput type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        )}
        <Field label="مين دفع؟" className={foreign ? "" : "col-span-2"}>
          <Select value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            <option value="">— لم يُحدد —</option>
            {participants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {participants.length > 1 && (
        <Field group label="من يشارك في هذا البند؟" hint="اضغط على الاسم لاستبعاده أو إشراكه — تُعاد قسمة التكلفة تلقائياً">
          <div className="flex flex-wrap gap-1.5">
            {participants.map((p) => {
              const out = excluded.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setExcluded(out ? excluded.filter((x) => x !== p.id) : [...excluded, p.id])}
                  className={cx(
                    "rounded-full border px-3 py-1 text-xs font-semibold transition",
                    out ? "border-sand-200 bg-sand-100 text-ink-500 line-through" : "border-teal-600 bg-teal-50 text-teal-900",
                  )}
                >
                  {p.displayName}
                  {p.weight !== 1 && <span className="num ms-1 opacity-70">×{p.weight}</span>}
                </button>
              );
            })}
          </div>
        </Field>
      )}

      <Field label="ملاحظات">
        <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="رقم الحجز، تفاصيل…" />
      </Field>

      <div className="flex gap-2 pt-1">
        <Button size="lg" className="flex-1" disabled={(actual ?? 0) > 0 && participants.length > 0 && !paidBy} onClick={save}>
          حفظ
        </Button>
        {onDelete && (
          <Button size="lg" variant="danger" onClick={onDelete}>
            حذف
          </Button>
        )}
      </div>
    </div>
  );
}
