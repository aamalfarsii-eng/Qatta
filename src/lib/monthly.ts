// ============================================================
// القطة الشهرية: قطة واحدة تمتد بالشهور، لكل شهر بنوده وتسويته،
// والأشخاص ينتقلون معها. أي مبلغ لم يُسدد ينتقل رصيداً للشهر التالي.
// كل الدوال هنا نقية (بدون واجهة) حتى تُختبر بسهولة.
// ============================================================

import type { EventBundle, ExpenseItem, Participant, QattaMonth } from "../types/budget.ts";
import { invalidSettlementItems, computeBalances, money } from "./accounting.ts";
import { nowIso, uuid } from "./ids.ts";
import { dateLocale } from "./i18n.ts";

// ---------- مفاتيح الشهور YYYY-MM ----------

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isMonthKey(k: unknown): k is string {
  return typeof k === "string" && MONTH_RE.test(k);
}

/** مفتاح الشهر لتاريخ معيّن بتوقيت الجهاز */
export function monthKeyOf(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function addMonths(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export const nextMonthKey = (key: string): string => addMonths(key, 1);
export const prevMonthKey = (key: string): string => addMonths(key, -1);

/** اسم الشهر بالعربي: «يناير 2027» */
export function formatMonth(key: string): string {
  const [y, m] = key.split("-").map(Number);
  try {
    return new Intl.DateTimeFormat(dateLocale(), { month: "long", year: "numeric" }).format(new Date(y, m - 1, 1));
  } catch {
    return key;
  }
}

// ---------- الشهور والأشخاص ----------

export function isMonthly(bundle: EventBundle): boolean {
  return bundle.event.type === "monthly";
}

export function newMonth(key: string): QattaMonth {
  return { key, status: "open", closedAt: null, closedBy: null };
}

/** شهور القطة مرتبة. إذا لم تُحفظ شهور بعد نستنتجها من البنود أو نبدأ بالشهر الحالي */
export function monthsOf(bundle: EventBundle, today: Date = new Date()): QattaMonth[] {
  const saved = (bundle.event.months ?? []).filter((m) => isMonthKey(m.key));
  if (saved.length) return [...saved].sort((a, b) => a.key.localeCompare(b.key));
  const keys = new Set(bundle.items.map((i) => i.monthKey).filter(isMonthKey));
  if (keys.size === 0) keys.add(monthKeyOf(today));
  return [...keys].sort().map(newMonth);
}

export function latestMonthKey(bundle: EventBundle, today: Date = new Date()): string {
  const ms = monthsOf(bundle, today);
  return ms[ms.length - 1].key;
}

/** البند بدون شهر (مثلاً أُضيف من رابط مشاركة قديم) يُحسب على آخر شهر */
export function itemMonthKey(item: { monthKey?: string | null }, fallback: string): string {
  return isMonthKey(item.monthKey) ? item.monthKey : fallback;
}

export function isActiveIn(p: Participant, key: string): boolean {
  return (!p.activeFrom || p.activeFrom <= key) && (!p.activeTo || key <= p.activeTo);
}

/** حصة المشارك في شهر معيّن: آخر تغيير سرى قبل الشهر أو فيه، وإلا الحصة الحالية */
export function weightIn(p: Participant, key: string): number {
  const steps = (p.weightHistory ?? []).filter((s) => isMonthKey(s.from) && s.from <= key);
  if (!steps.length) return p.weight;
  return steps.reduce((a, b) => (b.from > a.from ? b : a)).weight;
}

/**
 * تغيير الحصة من شهر معيّن وما بعده، والشهور السابقة تبقى بحصتها القديمة.
 * أول تغيير يحفظ الحصة القديمة كبداية، والتغييرات اللاحقة للشهر نفسه تُلغى لأن الجديد يسري عليها.
 */
export function setWeightFrom(bundle: EventBundle, participantId: string, key: string, weight: number): EventBundle {
  return {
    ...bundle,
    participants: bundle.participants.map((p) => {
      if (p.id !== participantId) return p;
      const base = p.weightHistory?.length ? p.weightHistory : [{ from: "0000-01", weight: p.weight }];
      const kept = base.filter((s) => s.from < key);
      const history = [...kept, { from: key, weight }]
        .sort((a, b) => a.from.localeCompare(b.from))
        // خطوة لا تغيّر شيئاً عن اللي قبلها ما لها داعي
        .filter((s, i, arr) => i === 0 || s.weight !== arr[i - 1].weight);
      return { ...p, weight, weightHistory: history.length > 1 ? history : null };
    }),
  };
}

export function activeParticipants(bundle: EventBundle, key: string): Participant[] {
  return bundle.participants.filter((p) => isActiveIn(p, key)).map((p) => {
    const w = weightIn(p, key);
    return w === p.weight ? p : { ...p, weight: w };
  });
}

// ---------- عرض شهر واحد ----------

/** بنود وتسويات شهر واحد مع المشاركين فيه فقط (بدون رصيد منقول) */
function rawMonthBundle(bundle: EventBundle, key: string, fallback: string): EventBundle {
  return {
    event: bundle.event,
    categories: bundle.categories,
    participants: activeParticipants(bundle, key),
    items: bundle.items.filter((i) => itemMonthKey(i, fallback) === key),
    settlements: bundle.settlements.filter((s) => itemMonthKey(s, fallback) === key),
  };
}

/**
 * الرصيد المنقول إلى شهر معيّن: صافي كل الشهور السابقة لكل مشارك
 * (ما دفعه − ما عليه ± التحويلات المنفذة). موجب = له، سالب = عليه.
 */
export function carryInto(bundle: EventBundle, key: string, today: Date = new Date(),issues:{id:string;title:string}[]=[]): Record<string, number> {
  const fallback = latestMonthKey(bundle, today);
  const {toCents,fromCents}=money(bundle.event.baseCurrency);
  const cents = new Map<string, number>();
  for (const m of monthsOf(bundle, today)) {
    if (m.key >= key) break;
    const view=rawMonthBundle(bundle,m.key,fallback);
    for(const item of invalidSettlementItems(view))issues.push({id:item.id,title:m.key+" · "+item.title});
    for (const b of computeBalances(view)) {
      cents.set(b.participantId, (cents.get(b.participantId) ?? 0) + toCents(b.net));
    }
  }
  const out: Record<string, number> = {};
  for (const [id, c] of cents) if (c !== 0) out[id] = fromCents(c);
  return out;
}

/**
 * نسخة الحدث كما تظهر في شهر واحد: بنوده وتسوياته، والمشاركون فيه، والرصيد المنقول.
 * من خرج من القطة وعليه/له رصيد سابق يظهر بحصة 0 حتى تكتمل تسويته.
 */
export function monthView(bundle: EventBundle, key: string, today: Date = new Date()): EventBundle {
  const fallback = latestMonthKey(bundle, today);
  const raw = rawMonthBundle(bundle, key, fallback);
  const carryIssues:{id:string;title:string}[]=[];
  const carry = carryInto(bundle, key, today,carryIssues);
  const activeIds = new Set(raw.participants.map((p) => p.id));
  const carriers = bundle.participants.filter((p) => !activeIds.has(p.id) && carry[p.id]).map((p) => ({ ...p, weight: 0 }));
  return { ...raw, participants: [...raw.participants, ...carriers], carry,...(carryIssues.length?{carryIssues}:{}) };
}

/** يدمج تعديلات شهر واحد في الحدث الكامل (البنود والتسويات وإعدادات الحدث) */
export function mergeMonthView(full: EventBundle, view: EventBundle, key: string, today: Date = new Date()): EventBundle {
  const fallback = latestMonthKey(full, today);
  const inMonth = (x: { monthKey?: string | null }) => itemMonthKey(x, fallback) === key;
  return {
    event: view.event,
    categories: view.categories,
    participants: full.participants,
    items: [...full.items.filter((i) => !inMonth(i)), ...view.items.map((i) => ({ ...i, monthKey: key }))],
    settlements: [...full.settlements.filter((s) => !inMonth(s)), ...view.settlements.map((s) => ({ ...s, monthKey: key }))],
  };
}

/** الأرصدة التراكمية حتى نهاية شهر معيّن (للمشاركين والقوائم) */
export function monthlyBalances(bundle: EventBundle, key: string, today: Date = new Date()) {
  return computeBalances(monthView(bundle, key, today));
}

// ---------- بدء الشهر وإقفاله ----------

export interface RecurringSuggestion {
  item: ExpenseItem;
  amount: number;
}

/** البنود المكررة في آخر شهر تُقترح للشهر الجديد بمبالغها */
export function recurringSuggestions(bundle: EventBundle, today: Date = new Date()): RecurringSuggestion[] {
  const last = latestMonthKey(bundle, today);
  return bundle.items
    // المسترجع ليس مصروفًا متكررًا، ومبلغه السالب لا يصلح مخططًا للشهر الجديد
    .filter((i) => i.recurring && itemMonthKey(i, last) === last && !((i.actualAmount ?? 0) < 0))
    .map((item) => ({ item, amount: item.actualAmount ?? item.plannedAmount }));
}

/** المبالغ المحددة لكل شخص تتبع مبلغ الشهر الجديد بنفس النسبة، وإلا يصير البند غير صالح ويمنع إقفال الشهر */
function scaleShares(item: ExpenseItem, amount: number): ExpenseItem["splitRule"] {
  const rule = item.splitRule;
  if (!rule || rule.mode !== "amount") return rule;
  const { toCents, fromCents } = money(item.currency);
  const entries = Object.entries(rule.shares).filter(([, v]) => Number(v) > 0);
  const total = entries.reduce((a, [, v]) => a + toCents(Number(v)), 0);
  if (!total || total === toCents(amount)) return rule;
  let left = toCents(amount);
  const shares = Object.fromEntries(
    entries.map(([id, v], i) => {
      const units = i === entries.length - 1 ? left : Math.round((toCents(amount) * toCents(Number(v))) / total);
      left -= units;
      return [id, fromCents(units)];
    }),
  );
  return { ...rule, shares };
}

/**
 * يفتح الشهر التالي لآخر شهر وينسخ البنود المختارة بمبالغها كبنود مخططة.
 * الأشخاص ينتقلون تلقائياً (لا يُنسخون) لأن نطاقهم محفوظ بشهر البداية والخروج.
 */
export function startNextMonth(bundle: EventBundle, picks: RecurringSuggestion[], today: Date = new Date()): { bundle: EventBundle; key: string } {
  const months = monthsOf(bundle, today);
  const key = nextMonthKey(months[months.length - 1].key);
  const ts = nowIso();
  const active = new Set(bundle.participants.filter((p) => isActiveIn(p, key)).map((p) => p.id));
  const copies: ExpenseItem[] = picks.map(({ item, amount }) => ({
    ...item,
    id: uuid(),
    monthKey: key,
    recurring: true,
    status: "planned",
    plannedAmount: amount,
    actualAmount: null,
    paidByParticipantId: null,
    payers: null,
    splitRule: scaleShares(item, amount),
    dueDate: null,
    excludedParticipantIds: item.excludedParticipantIds.filter((id) => active.has(id)),
    createdAt: ts,
    updatedAt: ts,
  }));
  return {
    key,
    bundle: {
      ...bundle,
      event: { ...bundle.event, months: [...months, newMonth(key)] },
      items: [...bundle.items, ...copies],
    },
  };
}

function patchMonth(bundle: EventBundle, key: string, patch: Partial<QattaMonth>, today: Date): EventBundle {
  const months = monthsOf(bundle, today).map((m) => (m.key === key ? { ...m, ...patch } : m));
  return { ...bundle, event: { ...bundle.event, months } };
}

export function closeMonth(bundle: EventBundle, key: string, byName: string, today: Date = new Date()): EventBundle {
  if(invalidSettlementItems(monthView(bundle,key,today)).length)return bundle;
  return patchMonth(bundle, key, { status: "closed", closedAt: nowIso(), closedBy: byName }, today);
}

/** إعادة فتح شهر مقفل تُسجّل من فتحه ومتى */
export function reopenMonth(bundle: EventBundle, key: string, byName: string, today: Date = new Date()): EventBundle {
  return patchMonth(bundle, key, { status: "open", reopenedAt: nowIso(), reopenedBy: byName }, today);
}

// ---------- الأشخاص ----------

/** هل للشخص أي أثر في الشهور قبل هذا الشهر؟ (شارك في بند، دفعه، أو تحويل) */
function hasHistoryBefore(bundle: EventBundle, p: Participant, key: string, today: Date): boolean {
  const fallback = latestMonthKey(bundle, today);
  const monthOf = (x: { monthKey?: string | null }) => itemMonthKey(x, fallback);
  return (
    bundle.items.some((i) => {
      const k = monthOf(i);
      return k < key && (i.paidByParticipantId === p.id || (i.payers ?? []).some((x) => x.participantId === p.id) || (isActiveIn(p, k) && !i.excludedParticipantIds.includes(p.id)));
    }) ||
    bundle.settlements.some((s) => monthOf(s) < key && (s.fromParticipantId === p.id || s.toParticipantId === p.id))
  );
}

/** مدفوعات أو تحويلات للمشارك من هذا الشهر وما بعده: إخراجه يلغيها ويغيّر أرصدة الآخرين */
export function moneyFromMonth(bundle: EventBundle, participantId: string, key: string, today: Date = new Date()): number {
  const fallback = latestMonthKey(bundle, today);
  const paid = bundle.items.filter((i) => itemMonthKey(i, fallback) >= key && (i.paidByParticipantId === participantId || (i.payers ?? []).some((x) => x.participantId === participantId)) && i.actualAmount);
  const moved = bundle.settlements.filter((s) => itemMonthKey(s, fallback) >= key && (s.fromParticipantId === participantId || s.toParticipantId === participantId));
  return paid.length + moved.length;
}

/**
 * إخراج شخص من الشهر الحالي وما بعده فقط: حسابات الشهور السابقة لا تتغير.
 * إذا لم يكن له أي أثر سابق يُحذف تماماً.
 */
export function removeFromMonth(bundle: EventBundle, participantId: string, key: string, today: Date = new Date()): EventBundle {
  const p = bundle.participants.find((x) => x.id === participantId);
  if (!p) return bundle;
  const fallback = latestMonthKey(bundle, today);
  const fromHere = (x: { monthKey?: string | null }) => itemMonthKey(x, fallback) >= key;
  const keepHistory = hasHistoryBefore(bundle, p, key, today);
  return {
    ...bundle,
    participants: keepHistory
      ? bundle.participants.map((x) => (x.id === participantId ? { ...x, activeTo: prevMonthKey(key) } : x))
      : bundle.participants.filter((x) => x.id !== participantId),
    items: bundle.items.map((i) =>
      !keepHistory || fromHere(i)
        ? {
            ...i,
            paidByParticipantId: i.paidByParticipantId === participantId ? null : i.paidByParticipantId,
            excludedParticipantIds: i.excludedParticipantIds.filter((x) => x !== participantId),
          }
        : i,
    ),
    settlements: bundle.settlements.filter(
      (s) => (keepHistory && !fromHere(s)) || (s.fromParticipantId !== participantId && s.toParticipantId !== participantId),
    ),
  };
}

/** ملخص شهر للبطاقات: الحالة وعدد البنود */
export function monthStatusLabel(m: QattaMonth, settled: boolean): string {
  if (m.status === "closed") return "مقفل";
  return settled ? "مُسوّى" : "مفتوح";
}

/** سجل البيت يكتب الشهر برمزه (2026-11)، ونعرضه باسمه */
export const activityText = (summary: string): string => summary.replace(/\b\d{4}-(0[1-9]|1[0-2])\b/g, (k) => formatMonth(k));
