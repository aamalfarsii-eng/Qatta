"use client";

import { useEffect, useRef, useState } from "react";
import type { BudgetCategory, BudgetEvent, CategoryKey, ExpenseItem, ItemPayer, ItemSplitRule, Participant } from "@/types/budget";
import { CATEGORY_ICONS, CATEGORY_KEYS, CATEGORY_LABELS, SUPPORTED_CURRENCIES } from "@/types/budget";
import { currencyDecimals, daysPresent, itemSplitIssue, toBase } from "@/lib/accounting";
import { isoLocal } from "@/lib/quickDates";
import { PayersEditor, SplitEditor } from "./SplitEditor";
import { splitsV2Enabled } from "@/lib/features";
import {useRate} from "./useRate";
import { createItem } from "@/lib/factory";
import { amountRejected, partialAllowed, readEntry, refundPlan, signedAmount } from "@/lib/itemEntry";
import { formatMoney } from "@/lib/format";
import { guessCategory } from "@/lib/categoryGuess";
import { AmountInput, Button, canAutoFocus, Field, Select, TextInput, cx } from "../ui";
import { Glyph } from "../Icon";

/** autoCategory: التصنيف افتراضي فقط، فنقترحه من اسم البند */
export type ItemDraft = Partial<ExpenseItem> & { autoCategory?: boolean; /** يفتح على «مبلغ مسترجع» */ refund?: boolean };

/** هل بدأ الحدث؟ قبل بدايته نفترض أن البند مخطط، وبعدها نفترض أنه مدفوع */
function startedAlready(event: BudgetEvent): boolean {
  if (!event.startDate) return true;
  return event.startDate <= new Date().toISOString().slice(0, 10);
}

/**
 * نموذج البند: الاسم والمبلغ فقط، والباقي تلقائي.
 * - الدافع = أنت، والمشاركون = الكل، والعملة = عملة الحدث.
 * - مبلغ واحد مع مفتاح «مدفوع» بدل المخطط/الفعلي/الحالة.
 * - الفئة والدافع والاستبعاد والعملة والجهة والاستحقاق والمرحلة والملاحظات تحت «تفاصيل».
 */
export function ItemForm({
  event,
  participants,
  categories,
  canAssignPhase = true,
  meParticipantId,
  monthKey,
  initial,
  onSave,
  onDelete,
  knownVendors = [],
  advancedSplits = true,
  running = false,
}: {
  /** أسماء الجهات المستخدمة سابقًا في الحدث، للاختيار بدل الكتابة (تجنّب جهة مكررة بخطأ إملائي) */
  knownVendors?: string[];
  /** صفحة المشاركة للضيوف لا تحفظ التقسيم المخصص */
  advancedSplits?: boolean;
  /** المشروع القائم: المصروف مدفوع افتراضيًا ويمكن أن يتكرر كل شهر */
  running?: boolean;
  event: BudgetEvent;
  participants: Participant[];
  categories?: BudgetCategory[];
  canAssignPhase?: boolean;
  /** مشارك المستخدم الحالي: الدافع الافتراضي */
  meParticipantId?: string | null;
  /** في القطة الشهرية: شهر البند */
  monthKey?: string;
  initial?: ItemDraft;
  onSave: (item: ExpenseItem) => void;
  onDelete?: () => void;
}) {
  const editing = !!initial?.id;
  const wasPaid = initial?.actualAmount != null;
  const monthly = event.type === "monthly";
  // بند مخطط يتحول إلى مدفوع: نحتفظ بمبلغه المخطط للمقارنة بالخطة
  const keptPlan = editing && !wasPaid && (initial?.plannedAmount ?? 0) > 0 ? initial!.plannedAmount! : null;

  const [title, setTitle] = useState(initial?.title ?? "");
  const [paid, setPaid] = useState(editing ? wasPaid : initial?.actualAmount != null || initial?.status === "paid" || (initial?.status!=="planned" && initial?.plannedAmount == null && (running || startedAlready(event))));
  const [partial,setPartial]=useState(event.type==="project" && wasPaid && initial?.status!=="paid");
  const entry = readEntry(wasPaid ? initial!.actualAmount : initial?.plannedAmount);
  const [amount, setAmount] = useState<number | null>(entry.amount);
  const [refundOn, setRefundOn] = useState(entry.refund || !!initial?.refund);
  // الاسترجاع مبلغ وصل فعلًا، فلا معنى له في بند غير مدفوع
  const refund = paid && refundOn;
  // المبلغ المخطط يظهر منفصلاً فقط إن اختلف عن المدفوع
  const [planOverride, setPlanOverride] = useState<number | null>(
    wasPaid && (initial?.plannedAmount ?? 0) > 0 && initial!.plannedAmount !== initial!.actualAmount ? initial!.plannedAmount! : null,
  );
  const [recurring, setRecurring] = useState(!!initial?.recurring);

  const defaultPayer =
    initial?.paidByParticipantId ?? (meParticipantId && participants.some((p) => p.id === meParticipantId) ? meParticipantId : participants.length === 1 ? participants[0].id : "");
  const [paidBy, setPaidBy] = useState<string>(defaultPayer);
  const [categoryKey, setCategoryKey] = useState<CategoryKey>(initial?.categoryKey ?? categories?.[0]?.key ?? "supplies");
  // التصنيف يُقترح من الاسم أثناء الكتابة، إلى أن يختاره المستخدم بنفسه
  const [catPicked, setCatPicked] = useState(editing || (!!initial?.categoryKey && !initial?.autoCategory));
  const [catGuessed, setCatGuessed] = useState(false);
  const pickCategory = (k: CategoryKey) => {
    setCategoryKey(k);
    setCatPicked(true);
    setCatGuessed(false);
  };
  const onTitle = (v: string) => {
    setTitle(v);
    if (catPicked) return;
    const g = guessCategory(v, categories);
    if (g && g !== categoryKey) {
      setCategoryKey(g);
      setCatGuessed(true);
    }
  };
  const chipRow = useRef<HTMLDivElement>(null);
  // الشريحة المختارة تنزلق إلى مجال الرؤية داخل صفها (بدون تحريك النافذة)
  useEffect(() => {
    const row = chipRow.current;
    const on = row?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!row || !on) return;
    const r = row.getBoundingClientRect();
    const c = on.getBoundingClientRect();
    if (c.left < r.left || c.right > r.right) row.scrollBy({ left: c.left - r.left - (r.width - c.width) / 2, behavior: "smooth" });
  }, [categoryKey]);
  const chipCats: { key: CategoryKey; name: string; icon?: string }[] = categories?.length
    ? categories.map((c) => ({ key: c.key, name: c.name }))
    : CATEGORY_KEYS.map((k) => ({ key: k, name: CATEGORY_LABELS[k], icon: CATEGORY_ICONS[k] }));
  const [excluded, setExcluded] = useState<string[]>(initial?.excludedParticipantIds ?? []);
  const [currency, setCurrency] = useState(initial?.currency ?? event.baseCurrency);
  const {rate,setRate,hint,resetRate}=useRate(currency,event.baseCurrency,editing?initial?.exchangeRate:null);
  const [vendor, setVendor] = useState(initial?.vendor ?? "");
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? "");
  const [phaseId, setPhaseId] = useState(initial?.phaseId ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [details, setDetails] = useState((event.type==="project"&&!running)||!!initial?.splitRule||!!initial?.payers?.length);
  const [splitRule, setSplitRule] = useState<ItemSplitRule | null>(initial?.splitRule && initial.splitRule.mode !== "weight" && !initial.splitRule.byDays ? initial.splitRule : null);
  // الرحلات: قسمة حسب أيام حضور كل مشارك (اللي وصل متأخر أو غادر بدري يدفع أيامه بس)
  const [byDays, setByDays] = useState<{ from: string; to: string } | null>(initial?.splitRule?.byDays ?? null);
  const [payers, setPayers] = useState<ItemPayer[] | null>(initial?.payers?.length ? initial.payers : null);
  const [issue, setIssue] = useState<string | null>(null);

  const precision=currencyDecimals(currency);
  const v2 = advancedSplits && splitsV2Enabled();
  const foreign = currency !== event.baseCurrency;
  const changeCurrency = (c: string) => {
    setCurrency(c);
    resetRate();
  };

  const needsPayer = paid && (amount ?? 0) > 0 && participants.length > 0 && !paidBy && !payers?.length;
  const sharing = participants.filter((p) => !excluded.includes(p.id));
  // المحذوفون ما يطلعون في الاختيارات، إلا لو مرتبطين بهذا البند نفسه
  const shown = participants.filter((p) => !p.removedAt || p.id === paidBy || !!payers?.some((x) => x.participantId === p.id) || excluded.includes(p.id) || (!!splitRule && p.id in splitRule.shares));
  const payerName = participants.find((p) => p.id === paidBy)?.displayName;
  const categoryName = categories?.find((c) => c.key === categoryKey)?.name ?? CATEGORY_LABELS[categoryKey] ?? "مصروف";

  const isPartial=partial&&partialAllowed(event.type,paid,refund);
  const invalidPartial=isPartial&&(!(amount&&amount>0)||(planOverride??keptPlan??0)<=amount);
  const [amountError, setAmountError] = useState(false);
  const sent = useRef(false);
  const save = () => {
    if (amountRejected(amount, title, refund)) {
      setAmountError(true);
      return;
    }
    if(invalidPartial){setDetails(true);return;}
    if (foreign && (!rate || rate <= 0 || !Number.isFinite(rate))) { setDetails(true); return; }
    if (needsPayer) {
      setDetails(true);
      return;
    }
    const base = editing ? ({ ...(initial as ExpenseItem) } as ExpenseItem) : createItem(event, { title: title || "بند", categoryKey, monthKey });
    const value = signedAmount(amount ?? 0, refund);
    const planned = refund ? refundPlan(planOverride, keptPlan) : paid ? planOverride ?? keptPlan ?? value : value;
    const multiPayers = paid && payers?.length ? payers.filter((p) => p.amount > 0) : null;
    // نرسل الحقول الجديدة فقط عند استخدامها أو عند مسح قيمة سابقة
    const extra: Partial<ExpenseItem> = {};
    if (byDays) extra.splitRule = { mode: "weight", shares: {}, byDays };
    else if (splitRule || initial?.splitRule) extra.splitRule = splitRule;
    if (multiPayers?.length || initial?.payers?.length) extra.payers = multiPayers?.length ? multiPayers : null;
    const draft = {
      ...base,
      title: title.trim() || categoryName,
      ...(event.type === "project" ? { phaseId: phaseId || null } : {}),
      ...(monthly || running ? { recurring } : {}),
      vendor: vendor.trim() || null,
      categoryKey,
      status: paid ? (isPartial?"booked":"paid") : initial?.status === "booked" ? "booked" : "planned",
      currency,
      exchangeRate: foreign ? rate! : 1,
      plannedAmount: planned,
      actualAmount: paid ? value : null,
      paidByParticipantId: paid ? paidBy || null : null,
      dueDate: dueDate || null,
      notes: notes.trim() || null,
      excludedParticipantIds: excluded,
      ...extra,
      ...(multiPayers?.length ? { paidByParticipantId: multiPayers[0].participantId } : {}),
      updatedAt: new Date().toISOString(),
    } as ExpenseItem;
    const problem = participants.length ? itemSplitIssue(draft, participants) : null;
    if (problem && (splitRule || multiPayers?.length)) {
      setIssue(problem);
      setDetails(true);
      return;
    }
    setIssue(null);
    // ضغطتين سريعة على الحفظ ما تضيف البند مرتين
    if (sent.current) return;
    sent.current = true;
    onSave(draft);
  };

  // Enter في أي حقل يحفظ البند: نُخرج المؤشر أولًا ليُعتمد المبلغ المكتوب، ثم نحفظ بعد تحديث الحالة
  const saveRef = useRef(save);
  saveRef.current = save;
  return (
    <div
      className="space-y-4"
      onKeyDown={(e) => {
        const t = e.target;
        if (e.key !== "Enter" || e.nativeEvent.isComposing || !(t instanceof HTMLInputElement) || ["checkbox", "radio", "file"].includes(t.type)) return;
        e.preventDefault();
        t.blur();
        window.setTimeout(() => saveRef.current(), 0);
      }}
    >
      <Field label="وش المصروف؟">
        <TextInput
          value={title}
          onChange={(e) => onTitle(e.target.value)}
          placeholder={monthly ? "مثال: فاتورة الكهرباء" : event.type === "trip" ? "مثال: عشاء أول ليلة" : "مثال: دفعة المورد"}
          autoFocus={!editing && canAutoFocus()}
        />
      </Field>

      {chipCats.length > 1 && (
        <div ref={chipRow} className="-mx-1 -mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1 scrollbar-none" role="radiogroup" aria-label="التصنيف">
          {chipCats.map((c) => {
            const on = c.key === categoryKey;
            return (
              <button
                key={c.key}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pickCategory(c.key)}
                className={cx(
                  "press flex h-9 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-semibold transition-colors",
                  on ? "cat-on border-teal-600 bg-teal-50 text-teal-900" : "border-sand-200 bg-surface text-ink-700",
                )}
              >
                {c.icon && <Glyph e={c.icon} size={16} />}
                {c.name}
                {on && catGuessed && <span className="guess-spark" aria-label="مقترح من الاسم">✦</span>}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <Field label={`المبلغ (${currency})`} className="min-w-32 flex-1" hint={foreign && amount && rate && rate>0 ? `≈ ${formatMoney(toBase(amount, rate, event.baseCurrency), event.baseCurrency)}` : undefined}>
          <AmountInput precision={precision} value={amount} onCommit={(value) => {
            // من يكتب ناقصًا قبل الرقم يقصد استرجاعًا
            if (value != null && value < 0) { setPaid(true); setRefundOn(true); }
            setAmount(value == null ? null : Math.abs(value));
            setAmountError(false);
          }} nullable placeholder="0" className="h-12 text-xl font-bold" />
        </Field>
        <button
          type="button"
          role="switch"
          aria-label="تم دفع المصروف"
          aria-checked={paid}
          onClick={() => setPaid(!paid)}
          className={cx("press h-12 shrink-0 rounded-[14px] px-4 text-sm font-bold transition", paid ? "btn-primary" : "bg-sand-100 text-ink-700")}
        >
          {paid ? "✓ مدفوع" : "مخطط بس"}
        </button>
        {amountError && <span role="alert" className="basis-full text-sm text-red-700 dark:text-red-300">{refund ? "أدخل المبلغ المسترجع." : "أدخل مبلغًا. للبند المجاني اكتب اسمه وأدخل صفرًا."}</span>}
      </div>

      {paid && (
        <div className="-mt-1 text-sm">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-ink-700">
            <input type="checkbox" checked={refundOn} onChange={(e) => { setRefundOn(e.target.checked); setAmountError(false); }} className="h-5 w-5 accent-teal-700" />
            مبلغ مسترجع
          </label>
          {refund && <p role="status" className="leading-relaxed text-ink-500">اكتب المبلغ اللي رجع بدون علامة ناقص. ينقص من إجمالي المصروف، ويرجع لكل مشارك نصيبه.</p>}
        </div>
      )}

      {event.type === "trip" && !editing && !startedAlready(event) && (
        <p role="status" className="text-sm leading-relaxed text-ink-700">
          {refund ? "سيُخصم المبلغ المسترجع من القطة بعد الحفظ." : paid ? "سيدخل هذا المصروف في القطة بعد الحفظ." : "بند مخطط: يُحفظ في الخطة ولا يدخل في القطة لين تعلّمه مدفوع."}
        </p>
      )}
      {partialAllowed(event.type,paid,refund)&&<div className="rounded-xl bg-teal-50 p-3 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={partial} onChange={e=>{setPartial(e.target.checked);setDetails(true)}}/>سداد جزئي</label>
        {partial&&<p className="mt-1">أدخل إجمالي ما دفعه هذا الدافع حتى الآن، وسجّل كامل قيمة البند في المبلغ المخطط. إذا اختلف الدافع، قسّم التكلفة إلى بنود منفصلة.</p>}
        {invalidPartial&&<p className="n-down">يجب أن يكون المدفوع أكبر من صفر وأقل من المخطط. عند اكتمال الدفع ألغِ السداد الجزئي.</p>}
      </div>}
      {(monthly || running) && (
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink-700">
          <input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} className="h-5 w-5 accent-teal-700" />
          يتكرر كل شهر
          <span className="text-xs font-normal text-ink-500">يُقترح عند بدء الشهر الجديد</span>
        </label>
      )}

      {/* ملخص الافتراضات بدل الحقول، وزر واحد لتغييرها */}
      <button
        type="button"
        onClick={() => setDetails(!details)}
        aria-expanded={details}
        className={cx(
          "flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-start text-xs",
          needsPayer ? "bg-saffron-100 text-saffron-800" : "bg-sand-50 text-ink-700",
        )}
      >
        <span className="min-w-0">
          <span className="font-semibold">{categoryName}</span>
          {paid && <> · {needsPayer ? (refund ? "حدد من استلم" : "حدد من دفع") : payers?.length ? (refund ? `استلمها ${payers.length} أشخاص` : `دفعها ${payers.length} أشخاص`) : `${refund ? "المستلم:" : "الدافع:"} ${paidBy && paidBy === meParticipantId ? "أنت" : payerName ?? "—"}`}</>}
          {participants.length > 1 && <> · {splitRule ? (splitRule.mode === "percent" ? "بنسب محددة" : "بمبالغ محددة") : excluded.length ? `على ${sharing.length} من ${participants.length}` : "على الكل"}</>}
          {foreign && <> · {currency}</>}
        </span>
        <span className="shrink-0 font-bold text-teal-700">{details ? "إخفاء" : "تفاصيل"}</span>
      </button>

      {details && (
        <div className="space-y-4 rounded-2xl border border-sand-200 p-3">
          {chipCats.length > 1 ? null : categories?.length ? (
            <Field label="البند الرئيسي">
              <Select value={categoryKey} onChange={(e) => pickCategory(e.target.value as CategoryKey)}>
                {categories.map((category) => (
                  <option key={category.id} value={category.key}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <div className="grid grid-cols-5 gap-1.5">
              {CATEGORY_KEYS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => pickCategory(k)}
                  className={cx(
                    "rounded-xl border px-1 py-2 text-center text-2xs font-semibold leading-tight transition",
                    categoryKey === k ? "border-teal-600 bg-teal-50 text-teal-900" : "border-sand-200 text-ink-700",
                  )}
                >
                  <span className="mx-auto mb-0.5 block w-fit"><Glyph e={CATEGORY_ICONS[k]} size={22} /></span>
                  {CATEGORY_LABELS[k]}
                </button>
              ))}
            </div>
          )}

          {paid && participants.length > 0 && (
            <PayersEditor
              refund={refund}
              allowMulti={v2}
              participants={shown}
              meParticipantId={meParticipantId}
              paidBy={paidBy}
              setPaidBy={setPaidBy}
              payers={payers}
              setPayers={setPayers}
              amount={amount}
              currency={currency}
              precision={precision}
            />
          )}

          {participants.length > 1 && (
            <Field group label="من يشارك في هذا البند؟" hint="اضغط على الاسم لاستبعاده أو إشراكه">
              <div className="flex flex-wrap gap-1.5">
                {shown.map((p) => {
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

          {v2 && participants.length > 1 && event.type === "trip" && (
            <div className="space-y-2 rounded-xl bg-surface p-3 text-sm">
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" className="accent-teal-700" checked={!!byDays} onChange={(e) => setByDays(e.target.checked ? { from: event.startDate || dueDate || isoLocal(new Date()), to: event.endDate || event.startDate || dueDate || isoLocal(new Date()) } : null)} />
                قسّم حسب أيام الحضور
              </label>
              {byDays && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-ink-500">من<input type="date" className="mt-1 block w-full rounded-lg border bg-transparent p-2" value={byDays.from} onChange={(e) => setByDays({ from: e.target.value, to: byDays.to < e.target.value ? e.target.value : byDays.to })} /></label>
                    <label className="text-xs text-ink-500">إلى<input type="date" className="mt-1 block w-full rounded-lg border bg-transparent p-2" value={byDays.to} min={byDays.from} onChange={(e) => setByDays({ ...byDays, to: e.target.value })} /></label>
                  </div>
                  <ul className="text-xs text-ink-700">
                    {shown.filter((p) => !excluded.includes(p.id) && p.weight > 0).map((p) => <li key={p.id}>{p.displayName} · {daysPresent(p, byDays.from, byDays.to)} {"يوم"}{p.weight !== 1 ? ` × ${p.weight}` : ""}</li>)}
                  </ul>
                  <p className="text-xs text-ink-500">تاريخ الوصول والمغادرة لكل واحد من صفحة المشاركين.</p>
                </>
              )}
            </div>
          )}

          {v2 && participants.length > 1 && !byDays && (
            <SplitEditor
              participants={shown}
              excluded={excluded}
              rule={splitRule}
              onChange={setSplitRule}
              amount={amount}
              currency={currency}
              precision={precision}
            />
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="العملة">
              <Select value={currency} onChange={(e) => changeCurrency(e.target.value)}>
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            {foreign ? (
              <Field label={`سعر الصرف \u20661 ${currency} = ${rate && rate > 0 ? Number(rate.toFixed(4)) : "?"} ${event.baseCurrency}\u2069`} hint={hint}>
                <AmountInput precision={8} value={rate} onCommit={setRate} nullable />
              </Field>
            ) : (
              <Field label="تاريخ الاستحقاق">
                <TextInput type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </Field>
            )}
            {paid && !refund && (
              <Field label="المبلغ المخطط" hint="اتركه فارغاً إن كان مثل المدفوع">
                <AmountInput precision={precision} value={planOverride} onCommit={setPlanOverride} nullable placeholder={keptPlan != null ? String(keptPlan) : "—"} />
              </Field>
            )}
            {foreign && (
              <Field label="تاريخ الاستحقاق">
                <TextInput type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </Field>
            )}
            <Field group label={event.type==="project"?"المقاول أو الجهة":"الجهة"} className={(paid && !refund) === foreign ? "col-span-2" : ""}>
              <VendorCombo label={event.type==="project"?"المقاول أو الجهة":"الجهة"} value={vendor} onChange={setVendor} options={Array.from(new Set([...participants.filter(p=>p.projectRole==="contractor").map(p=>p.displayName),...knownVendors].map(v=>v.trim()).filter(Boolean)))} />
            </Field>
          </div>

          {canAssignPhase && !!event.phases?.length && (
            <Field label="المرحلة">
              <Select value={phaseId} onChange={(e) => setPhaseId(e.target.value)}>
                <option value="">بدون مرحلة</option>
                {event.phases.map((phase) => (
                  <option key={phase.id} value={phase.id}>
                    {phase.title}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <Field label="ملاحظات">
            <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="رقم الحجز، تفاصيل…" />
          </Field>
        </div>
      )}

      {issue && <p role="alert" className="rounded-xl bg-saffron-100 px-3 py-2 text-sm font-semibold text-saffron-800">{issue}</p>}
      {foreign&&!details&&<button type="button" onClick={()=>setDetails(true)}>{hint} · تعديل سعر الصرف</button>}
      <div className="flex gap-2 pt-1">
        <Button size="lg" className="h-14 flex-1 text-lg" onClick={save}>
          {needsPayer ? (refund ? "حدد من استلم" : "حدد من دفع") : "حفظ"}
        </Button>
        {onDelete && (
          <Button size="lg" variant="danger" className="h-14" onClick={onDelete}>
            حذف
          </Button>
        )}
      </div>
    </div>
  );
}


/** حقل الجهة مع قائمة منسدلة حقيقية (datalist لا يفتح بالسهم في أندرويد) */
function VendorCombo({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const q = value.trim().toLowerCase();
  const exact = options.some((o) => o.toLowerCase() === q);
  const list = (q && !exact ? options.filter((o) => o.toLowerCase().includes(q)) : options).slice().sort((a, b) => a.localeCompare(b, "ar")).slice(0, 30);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  return (
    <div ref={box} className="relative">
      <TextInput aria-label={label} role="combobox" aria-expanded={open} aria-controls="vendor-options" autoComplete="off" value={value} placeholder="متجر، شركة…" className="pe-11"
        onChange={(e) => { onChange(e.target.value); setOpen(true); }} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }} />
      <button type="button" aria-label="قائمة الجهات" onClick={() => setOpen((o) => !o)} className="press absolute inset-y-0 end-0 grid w-11 place-items-center text-ink-500">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={cx("transition-transform duration-200", open && "rotate-180")} aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <ul id="vendor-options" role="listbox" className="drop-in absolute inset-x-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-2xl border border-sand-200 bg-surface p-1 shadow-lg">
          {list.length ? list.map((o) => (
            <li key={o} role="option" aria-selected={o === value}>
              <button type="button" className={cx("press block w-full rounded-xl px-3 py-2.5 text-start text-sm", o === value ? "bg-teal-50 font-bold text-teal-900" : "hover:bg-sand-100")} onClick={() => { onChange(o); setOpen(false); }}>{o}</button>
            </li>
          )) : <li className="px-3 py-2.5 text-xs leading-relaxed text-ink-500">{options.length ? "لا توجد جهة بهذا الاسم. اكتبه كاملًا وسيُحفظ مع البند." : "لا توجد جهات محفوظة بعد. اكتب الاسم وسيظهر هنا في المرات القادمة."}</li>}
        </ul>
      )}
    </div>
  );
}
