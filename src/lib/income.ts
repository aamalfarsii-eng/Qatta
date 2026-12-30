// المشروع القائم: دخل ومصاريف وصافي لكل شهر.
// وجود bundle.income (ولو فارغًا) يعني أن المشروع يسجّل الدخل. المشاريع الأخرى لا تتغير إطلاقًا.
//
// التخزين: سجل الدخل صف في expense_items بتصنيف محجوز، وصف التصنيف نفسه في budget_categories هو علامة التفعيل.
// الفصل يتم عند القراءة والجمع عند الكتابة، فلا يصل الدخل لأي حساب مصاريف، ولا تحتاج الميزة ترحيل قاعدة بيانات.
import type { BudgetCategory, EventBundle, EventSummary, ExpenseItem } from "../types/budget.ts";
import { currencyDecimals, itemActualBase } from "./accounting.ts";
import { uuid } from "./ids.ts";

export const INCOME_KEY = "custom-1c0e-0000-1c0e" as const;

export const tracksIncome = (b: Pick<EventBundle, "income">): boolean => b.income !== undefined;

/** قبل الكتابة في الخادم: الدخل يرجع صفوفًا بين البنود */
export function packIncome(b: EventBundle): EventBundle {
  if (!b.income) return b;
  const { income, incomeSince: _since, ...rest } = b;
  // معرّف صف التصنيف = معرّف المشروع، حتى يتفق كل الأجهزة على صف واحد
  const marker: BudgetCategory = { id: b.event.id, eventId: b.event.id, key: INCOME_KEY, name: b.incomeSince ? `الدخل|${b.incomeSince}` : "الدخل", allocatedAmount: 0 };
  return { ...rest, categories: [...b.categories, marker], items: [...b.items, ...income.map((i) => ({ ...i, categoryKey: INCOME_KEY }))] };
}

/** بعد القراءة من الخادم: يفصل الدخل عن المصاريف */
export function unpackIncome(b: EventBundle): EventBundle {
  const income = b.items.filter((i) => i.categoryKey === INCOME_KEY);
  const marker = b.categories.find((c) => c.key === INCOME_KEY);
  if (!income.length && !marker) return b;
  const since = marker?.name.split("|")[1];
  return { ...b, categories: b.categories.filter((c) => c.key !== INCOME_KEY), items: b.items.filter((i) => i.categoryKey !== INCOME_KEY), income, ...(since && !Number.isNaN(Date.parse(since)) ? { incomeSince: since } : {}) };
}

// ---------- البناء والتشغيل ----------

/** يبدأ تسجيل الدخل في مشروع تحت التنفيذ: كل ما سُجّل فيه حتى الآن كلفة بناء. الوقت من البنود نفسها، فلا يتأثر بساعة الجهاز */
export function startIncome(b: EventBundle): EventBundle {
  const since = b.items.map((i) => i.createdAt).reduce((a, t) => (Date.parse(t) > Date.parse(a) ? t : a), b.event.createdAt);
  return { ...b, income: b.income ?? [], incomeSince: since };
}

export function stopIncome(b: EventBundle): EventBundle {
  const { income: _income, incomeSince: _since, ...rest } = b;
  return rest;
}

/** كلفة بناء: مربوط بمرحلة، أو مسجّل قبل أن يبدأ الدخل */
export const isBuildCost = (b: Pick<EventBundle, "incomeSince">, i: ExpenseItem): boolean =>
  !!i.phaseId || (!!b.incomeSince && Date.parse(i.createdAt) <= Date.parse(b.incomeSince));

/** هل للمشروع القائم مرحلة بناء تستحق العرض؟ المشروع الذي أُنشئ قائمًا لا تظهر له مراحل */
export const hasBuild = (b: EventBundle): boolean =>
  !!b.incomeSince || !!b.event.phases?.length || !!b.tasks?.length || b.items.some((i) => isBuildCost(b, i));

/** المشروع القائم في صفحة البناء: بنود البناء وحدها، حتى لا تأكل مصاريف التشغيل ميزانيته */
export function buildView(b: EventBundle): EventBundle {
  return b.income ? { ...stopIncome(b), items: b.items.filter((i) => isBuildCost(b, i)) } : b;
}

/** يعيد تعديلات صفحة البناء إلى المشروع الكامل */
export function mergeBuildView(full: EventBundle, next: EventBundle): EventBundle {
  if (!full.income) return next;
  return { ...next, items: [...next.items, ...full.items.filter((i) => !isBuildCost(full, i))], income: full.income, ...(full.incomeSince ? { incomeSince: full.incomeSince } : {}) };
}

/**
 * بنود التسوية: المصاريف كما هي، والدخل المستلم بإشارة سالبة (مثل الاسترجاع):
 * من استلم الدخل عليه نصيب شركائه منه. الدخل بلا مستلم محدد لا يدخل التسوية.
 */
export function settlementItems(b: EventBundle): ExpenseItem[] {
  if (!b.income?.length) return b.items;
  return [...b.items, ...b.income.filter((i) => i.actualAmount && i.paidByParticipantId).map((i) => ({ ...i, plannedAmount: 0, actualAmount: -i.actualAmount! }))];
}

/** حذف مشارك أو توزيع حصته يخص الدخل أيضًا: نعامله كبند أثناء العملية ثم نعيده لمكانه */
export function withIncomeAsItems<T extends { bundle: EventBundle }>(b: EventBundle, run: (all: EventBundle) => T): T {
  if (!b.income) return run(b);
  const { income, ...rest } = b;
  const ids = new Set(income.map((i) => i.id));
  const r = run({ ...rest, items: [...b.items, ...income] });
  return { ...r, bundle: { ...r.bundle, items: r.bundle.items.filter((i) => !ids.has(i.id)), income: r.bundle.items.filter((i) => ids.has(i.id)) } };
}

// ---------- الشهور والصافي ----------

/** تاريخ الحركة: تاريخها المكتوب، وإلا يوم تسجيلها */
export function entryDate(i: Pick<ExpenseItem, "dueDate" | "createdAt">): string {
  if (i.dueDate) return i.dueDate;
  const d = new Date(i.createdAt);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}
const monthOf = (i: ExpenseItem) => entryDate(i).slice(0, 7);

function adder(currency: string) {
  const f = 10 ** currencyDecimals(currency);
  const cents = (v: number) => Math.round(v * f);
  const total = (xs: ExpenseItem[]) => xs.reduce((s, i) => s + cents(itemActualBase(i, currency) ?? 0), 0) / f;
  return { total, minus: (a: number, b: number) => (cents(a) - cents(b)) / f };
}

export interface NetTotals {
  income: number;
  /** مصاريف التشغيل، بلا كلفة البناء */
  expenses: number;
  net: number;
}
export interface MonthLedger extends NetTotals {
  key: string;
  /** حركات تمت فعلًا، الأحدث أولًا */
  entries: { kind: "income" | "expense"; item: ExpenseItem }[];
  /** دخل ومصاريف مسجلة لهذا الشهر ولم تُستلم أو تُدفع بعد */
  pending: { kind: "income" | "expense"; item: ExpenseItem }[];
}

export function netTotals(b: EventBundle): NetTotals & { build: number } {
  const { total, minus } = adder(b.event.baseCurrency);
  const income = total(b.income ?? []), expenses = total(b.items.filter((i) => !isBuildCost(b, i)));
  return { income, expenses, net: minus(income, expenses), build: total(b.items.filter((i) => isBuildCost(b, i))) };
}

export function monthLedger(b: EventBundle, key: string): MonthLedger {
  const { total, minus } = adder(b.event.baseCurrency);
  const inc = (b.income ?? []).filter((i) => monthOf(i) === key);
  // المصروف غير المدفوع يخص الشهر فقط إذا له موعد فيه، وإلا فهو خطة بلا موعد
  const exp = b.items.filter((i) => monthOf(i) === key && !isBuildCost(b, i) && (i.actualAmount != null || !!i.dueDate));
  const rows = [...inc.map((item) => ({ kind: "income" as const, item })), ...exp.map((item) => ({ kind: "expense" as const, item }))]
    .sort((a, c) => entryDate(c.item).localeCompare(entryDate(a.item)) || c.item.createdAt.localeCompare(a.item.createdAt));
  const income = total(inc), expenses = total(exp);
  return { key, income, expenses, net: minus(income, expenses), entries: rows.filter((r) => r.item.actualAmount != null), pending: rows.filter((r) => r.item.actualAmount == null) };
}

/** أرقام المشروع القائم في القائمة: الشهر الحالي والصافي الكلي */
export function runningStats(b: EventBundle, month: string): EventSummary["running"] {
  if (!tracksIncome(b)) return undefined;
  const { income, expenses, net } = monthLedger(b, month);
  return { income, expenses, net, totalNet: netTotals(b).net };
}

const shift = (key: string, by: number) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};

/** أول شهر فيه حركة */
export function firstMonth(b: EventBundle, fallback: string): string {
  return [...(b.income ?? []), ...b.items.filter((i) => i.actualAmount != null && !isBuildCost(b, i))].map(monthOf).reduce((a, k) => (k < a ? k : a), fallback);
}

/** آخر n شهور حتى الشهر المحدد، الأقدم أولًا */
export function netHistory(b: EventBundle, until: string, n = 6): MonthLedger[] {
  return Array.from({ length: n }, (_, i) => monthLedger(b, shift(until, i - n + 1)));
}

/** نفس اليوم في شهر آخر، ويقف عند آخر يوم في الشهر القصير */
export function dayInMonth(key: string, day: number): string {
  const [y, m] = key.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${key}-${String(Math.min(Math.max(1, day), last)).padStart(2, "0")}`;
}

/** المتكرر من الشهور السابقة (إيجار، رواتب…) الذي لم يُسجّل في هذا الشهر بعد: آخر نسخة من كل اسم */
export function missingRecurring(b: EventBundle, key: string): { kind: "income" | "expense"; item: ExpenseItem }[] {
  const name = (i: ExpenseItem) => i.title.trim();
  const scan = (list: ExpenseItem[], kind: "income" | "expense") => {
    const here = new Set(list.filter((i) => monthOf(i) === key).map(name));
    const last = new Map<string, ExpenseItem>();
    for (const i of list) {
      if (monthOf(i) >= key) continue;
      const old = last.get(name(i));
      if (!old || entryDate(i) > entryDate(old) || (entryDate(i) === entryDate(old) && i.createdAt > old.createdAt)) last.set(name(i), i);
    }
    return [...last.values()].filter((i) => i.recurring && !here.has(name(i))).map((item) => ({ kind, item }));
  };
  return [...scan(b.income ?? [], "income"), ...scan(b.items.filter((i) => !isBuildCost(b, i)), "expense")];
}

/** يضيف المتكرر للشهر بنفس مبالغه «بانتظار» التأكيد، فلا يُحسب إلا بعد أن يُستلم أو يُدفع فعلًا */
export function addRecurring(b: EventBundle, key: string, now = new Date().toISOString()): EventBundle {
  const copy = (i: ExpenseItem): ExpenseItem => ({
    ...i, id: uuid(), status: "planned", plannedAmount: i.actualAmount ?? i.plannedAmount, actualAmount: null, payers: null, contractId: null,
    dueDate: dayInMonth(key, Number(entryDate(i).slice(8, 10))), notes: null, createdAt: now, updatedAt: now,
  });
  const rows = missingRecurring(b, key);
  return {
    ...b,
    income: [...(b.income ?? []), ...rows.filter((r) => r.kind === "income").map((r) => copy(r.item))],
    items: [...b.items, ...rows.filter((r) => r.kind === "expense").map((r) => copy(r.item))],
  };
}
