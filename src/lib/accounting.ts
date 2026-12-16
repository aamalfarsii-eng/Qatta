import {minorUnits} from "./minorUnits.ts";
// ============================================================
// المحرك المحاسبي: العملات، الإجماليات، الانحراف، الحصص بالأوزان،
// الاستبعاد، الدفعات المجدولة، وتقليل التحويلات (Min-Cash-Flow)
// كل الحسابات الحساسة للتقريب تتم بالهللات/السنتات (أعداد صحيحة)
// ============================================================

import type {
  BudgetTotals,
  CategoryBreakdown,
  CategoryKey,
  EventBundle,
  ExpenseItem,
  ExpenseSplit,
  Participant,
  ParticipantBalance,
  PaymentMilestone,
  Transfer,
} from "../types/budget.ts";
import { CATEGORY_KEYS, CATEGORY_LABELS } from "../types/budget.ts";

// ---------- أدوات رقمية ----------

export const toCents = (v: number): number => minorUnits(v,100);
export const fromCents = (c: number): number => c / 100;
export const round2 = (v: number): number => fromCents(toCents(v));

/** تحويل مبلغ من عملة البند إلى العملة الأساسية باستخدام سعر الصرف وقت الدفع */
export function money(currency:string) {
  const scale=currency==="JPY"?1:["BHD","KWD","OMR"].includes(currency)?1000:100;
  const toCents=(n:number)=>minorUnits(n,scale);
  const fromCents=(n:number)=>n/scale;
  const round2=(n:number)=>fromCents(toCents(n));
  const sum=(values:number[])=>fromCents(values.reduce((n,x)=>n+toCents(x),0));
  return {toCents,fromCents,round2,sum,scale};
}
export function toBase(amount: number, exchangeRate: number, currency="SAR"): number {
  const rate = Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : 1;
  const {scale}=money(currency);
  return minorUnits(amount,scale,rate)/scale;
}

export function itemPlannedBase(item: ExpenseItem,currency="SAR"): number {
  return toBase(item.plannedAmount || 0, item.exchangeRate,currency);
}

export function itemActualBase(item: ExpenseItem,currency="SAR"): number | null {
  return item.actualAmount == null ? null : toBase(item.actualAmount, item.exchangeRate,currency);
}

const sum = (xs: number[]): number => fromCents(xs.reduce((a, x) => a + toCents(x), 0));

// ---------- الحصص بالأوزان والاستبعاد ----------

/** المشاركون المشمولون في بند (بعد الاستبعاد). الاستبعاد الكامل يمنع التسوية */
export function includedParticipants(item: ExpenseItem, participants: Participant[]): Participant[] {
  const excluded = new Set(item.excludedParticipantIds);
  const inc = participants.filter((p) => !excluded.has(p.id) && p.weight > 0);
  return inc;
}

/**
 * تقسيم مبلغ (بالسنتات) على أوزان بطريقة "أكبر باقٍ" حتى يكون مجموع الحصص = المبلغ تماماً.
 */
export function splitCentsByWeight(totalCents: number, weights: { id: string; weight: number }[]): Map<string, number> {
  const result = new Map<string, number>();
  const totalWeight = weights.reduce((a, w) => a + Math.max(0, w.weight), 0);
  if (totalWeight <= 0 || weights.length === 0) return result;

  const sign = totalCents < 0 ? -1 : 1;
  const abs = Math.abs(totalCents);
  const raw = weights.map((w) => {
    const exact = (abs * Math.max(0, w.weight)) / totalWeight;
    return { id: w.id, floor: Math.floor(exact), frac: exact - Math.floor(exact) };
  });
  let remainder = abs - raw.reduce((a, r) => a + r.floor, 0);
  const order = [...raw].sort((a, b) => b.frac - a.frac || a.id.localeCompare(b.id));
  for (const r of order) {
    if (remainder <= 0) break;
    r.floor += 1;
    remainder -= 1;
  }
  for (const r of raw) result.set(r.id, sign * r.floor);
  return result;
}

/** حصص كل المشاركين في بند معيّن */
export function computeItemSplits(
  item: ExpenseItem,
  participants: Participant[],
  basis: "actual" | "planned" = "actual", currency="SAR",
): ExpenseSplit[] {
  const {toCents,fromCents}=money(currency);
  const amountBase = basis === "actual" ? itemActualBase(item,currency) ?? 0 : itemPlannedBase(item,currency);
  const inc = includedParticipants(item, participants);
  const incIds = new Set(inc.map((p) => p.id));
  const shares = splitCentsByWeight(toCents(amountBase), inc.map((p) => ({ id: p.id, weight: p.weight })));
  return participants.map((p) => ({
    itemId: item.id,
    participantId: p.id,
    included: incIds.has(p.id),
    amountBase: fromCents(shares.get(p.id) ?? 0),
  }));
}

/** تبديل استبعاد مشارك من بند (يعيد بنداً جديداً) */
export function toggleExclusion(item: ExpenseItem, participantId: string): ExpenseItem {
  const set = new Set(item.excludedParticipantIds);
  if (set.has(participantId)) set.delete(participantId);
  else set.add(participantId);
  return { ...item, excludedParticipantIds: [...set], updatedAt: new Date().toISOString() };
}

// ---------- الإجماليات والانحراف ----------

export function totalWeight(participants: Participant[]): number {
  return participants.reduce((a, p) => a + Math.max(0, p.weight), 0);
}

export function variancePercent(actual: number, planned: number): number | null {
  if (!planned) return null;
  return round2(((actual - planned) / planned) * 100);
}

export function computeTotals(bundle: EventBundle): BudgetTotals {
  const currency=bundle.event.baseCurrency;
  const {sum,round2}=money(currency);
  const { event, items, participants } = bundle;
  const itemsPlanned = sum(items.map(i=>itemPlannedBase(i,currency)));
  const plannedBase = event.budgetMode === "top_down" ? round2(event.totalBudget || 0) : itemsPlanned;
  const contingencyAmount = round2((plannedBase * Math.max(0, event.contingencyPercent || 0)) / 100);
  const plannedWithContingency = round2(plannedBase + contingencyAmount);
  const actualTotal = sum(items.map((i) => itemActualBase(i,currency) ?? 0));
  const variance = round2(actualTotal - plannedWithContingency);
  const tw = totalWeight(participants);
  return {
    itemsPlanned,
    plannedBase,
    contingencyAmount,
    plannedWithContingency,
    actualTotal,
    variance,
    variancePercent: variancePercent(actualTotal, plannedWithContingency),
    totalWeight: tw,
    perShareActual: tw > 0 ? round2(actualTotal / tw) : 0,
    perSharePlanned: tw > 0 ? round2(plannedWithContingency / tw) : 0,
    remainingBudget: round2(plannedWithContingency - actualTotal),
  };
}

/** المبلغ غير الموزّع على بنود (مفيد لمساعد التخطيط في نمط الميزانية الكلية) */
export function unallocatedBudget(bundle: EventBundle): number {
  const t = computeTotals(bundle);
  return Math.max(0, money(bundle.event.baseCurrency).round2(t.plannedWithContingency - t.itemsPlanned));
}

export function computeCategoryBreakdown(bundle: EventBundle): CategoryBreakdown[] {
  const currency=bundle.event.baseCurrency;
  const {sum,round2}=money(currency);
  const keys = new Set([...bundle.categories.map((category) => category.key), ...bundle.items.map((item) => item.categoryKey)]);
  return [...keys].map((key) => {
    const catItems = bundle.items.filter((i) => i.categoryKey === key);
    const cat = bundle.categories.find((c) => c.key === key);
    const planned = sum(catItems.map(i=>itemPlannedBase(i,currency)));
    const actual = sum(catItems.map((i) => itemActualBase(i,currency) ?? 0));
    return {
      key,
      name: cat?.name || CATEGORY_LABELS[key] || "مصروفات عامة",
      allocated: round2(cat?.allocatedAmount ?? 0),
      planned,
      actual,
      variance: round2(actual - planned),
    };
  });
}

/** توزيع الميزانية الكلية على التصنيفات بنسب مقترحة */
export const DEFAULT_ALLOCATION_RATIOS: Record<CategoryKey, number> = {
  transport: 0.3,
  lodging: 0.35,
  activities: 0.15,
  food: 0.15,
  supplies: 0.05,
};

export function suggestAllocations(total: number, ratios: Record<CategoryKey, number> = DEFAULT_ALLOCATION_RATIOS,currency="SAR"): Record<CategoryKey, number> {
  const {toCents,fromCents}=money(currency);
  const cents = splitCentsByWeight(
    toCents(total),
    CATEGORY_KEYS.map((k) => ({ id: k, weight: ratios[k] })),
  );
  const out = {} as Record<CategoryKey, number>;
  for (const k of CATEGORY_KEYS) out[k] = fromCents(cents.get(k) ?? 0);
  return out;
}

// ---------- القطة: الأرصدة والتسوية ----------

/** هل يدخل البند في حسابات القطة؟ (له مبلغ فعلي ودافع معروف) */
export function isQattaItem(item: ExpenseItem): boolean {
  return item.actualAmount != null && item.actualAmount !== 0 && !!item.paidByParticipantId;
}

export function computeBalances(bundle: EventBundle): ParticipantBalance[] {
  const currency=bundle.event.baseCurrency;
  const {toCents,fromCents}=money(currency);
  const { participants, items, settlements } = bundle;
  const paid = new Map<string, number>();
  const owed = new Map<string, number>();
  const sOut = new Map<string, number>();
  const sIn = new Map<string, number>();
  const add = (m: Map<string, number>, id: string, cents: number) => m.set(id, (m.get(id) ?? 0) + cents);
  const ids = new Set(participants.map((p) => p.id));

  for (const item of items) {
    if (!isQattaItem(item)) continue;
    const payer = item.paidByParticipantId!;
    if (!ids.has(payer)) continue;
    const actualCents = toCents(itemActualBase(item,currency) ?? 0);
    const inc = includedParticipants(item, participants);
    if(!inc.length)continue;
    add(paid, payer, actualCents);
    const shares = splitCentsByWeight(actualCents, inc.map((p) => ({ id: p.id, weight: p.weight })));
    for (const [pid, c] of shares) add(owed, pid, c);
  }
  for (const s of settlements) {
    if (!ids.has(s.fromParticipantId) || !ids.has(s.toParticipantId)) continue;
    add(sOut, s.fromParticipantId, toCents(s.amount));
    add(sIn, s.toParticipantId, toCents(s.amount));
  }
  const carry = bundle.carry ?? {};

  return participants.map((p) => {
    const pc = paid.get(p.id) ?? 0;
    const oc = owed.get(p.id) ?? 0;
    const so = sOut.get(p.id) ?? 0;
    const si = sIn.get(p.id) ?? 0;
    const cc = toCents(carry[p.id] ?? 0);
    // من حوّل مبلغاً يزيد رصيده، ومن استلم ينقص رصيده، والرصيد المنقول يُضاف كما هو
    const net = cc + pc - oc + so - si;
    return {
      participantId: p.id,
      displayName: p.displayName,
      paid: fromCents(pc),
      owed: fromCents(oc),
      settledOut: fromCents(so),
      settledIn: fromCents(si),
      carried: fromCents(cc),
      net: fromCents(net),
    };
  });
}

/**
 * تقليل عدد التحويلات (Min-Cash-Flow):
 * 1) نطابق أولاً المدينين والدائنين بنفس المبلغ تماماً (تحويل واحد يصفّي اثنين).
 * 2) ثم نطابق بشكل جشع أكبر مدين مع أكبر دائن.
 * النتيجة لا تتجاوز (عدد أصحاب الأرصدة غير الصفرية - 1) تحويلاً.
 */
export function simplifyDebts(balances: { participantId: string; net: number }[],currency="SAR"): Transfer[] {
  const {toCents,fromCents}=money(currency);
  const creditors: { id: string; c: number }[] = [];
  const debtors: { id: string; c: number }[] = [];
  for (const b of balances) {
    const c = toCents(b.net);
    if (c > 0) creditors.push({ id: b.participantId, c });
    else if (c < 0) debtors.push({ id: b.participantId, c: -c });
  }
  const entries=balances.filter(b=>toCents(b.net)!==0);
  if(entries.length>=4 && entries.length<=12){
    const size=1<<entries.length;
    const sums=new Float64Array(size),groups=new Int8Array(size),prev=new Int32Array(size);
    for(let mask=1;mask<size;mask++){
      const bit=mask&-mask;
      sums[mask]=sums[mask^bit]+toCents(entries[31-Math.clz32(bit)].net);
      for(let rest=mask;rest;rest&=rest-1){
        const before=mask^(rest&-rest);
        if(!prev[mask]||groups[before]>groups[prev[mask]])prev[mask]=before;
      }
      groups[mask]=groups[prev[mask]]+(sums[mask]===0?1:0);
    }
    if(!sums[size-1]&&groups[size-1]>1){
      const result:Transfer[]=[];let part:typeof entries=[];
      for(let m=size-1;m;m=prev[m]){
        part.push(entries[31-Math.clz32(m^prev[m])]);
        if(!sums[prev[m]]){result.push(...simplifyDebts(part,currency));part=[]}
      }
      return result;
    }
  }
  const transfers: Transfer[] = [];

  // المرحلة 1: التطابق التام
  for (const d of debtors) {
    const match = creditors.find((cr) => cr.c > 0 && cr.c === d.c);
    if (match) {
      transfers.push({ fromParticipantId: d.id, toParticipantId: match.id, amount: fromCents(d.c) });
      match.c = 0;
      d.c = 0;
    }
  }

  // المرحلة 2: الجشع (أكبر مقابل أكبر)
  const byDesc = (a: { id: string; c: number }, b: { id: string; c: number }) => b.c - a.c || a.id.localeCompare(b.id);
  for (;;) {
    const ds = debtors.filter((x) => x.c > 0).sort(byDesc);
    const cs = creditors.filter((x) => x.c > 0).sort(byDesc);
    if (ds.length === 0 || cs.length === 0) break;
    const d = ds[0];
    const cr = cs[0];
    const amt = Math.min(d.c, cr.c);
    transfers.push({ fromParticipantId: d.id, toParticipantId: cr.id, amount: fromCents(amt) });
    d.c -= amt;
    cr.c -= amt;
  }
  return transfers;
}

export function computeTransfers(bundle: EventBundle): Transfer[] {
  if(invalidSettlementItems(bundle).length)return [];
  const balances = computeBalances(bundle);
  if (bundle.event.type === "monthly") {
    const organizer = organizerOf(bundle);
    if (organizer) return collectToOrganizer(balances, organizer.id,bundle.event.baseCurrency);
  }
  return simplifyDebts(balances,bundle.event.baseCurrency);
}

/** منشئ الصندوق: المشارك المرتبط بمالك الحدث، وإلا أول مشارك */
export function organizerOf(bundle: EventBundle): Participant | undefined {
  return bundle.participants.find((p) => p.profileId && p.profileId === bundle.event.ownerId) ?? bundle.participants[0];
}

/**
 * الصندوق المشترك: كل من عليه مبلغ يحوّله لمنشئ الصندوق،
 * ومن دفع أكثر من حصته يبقى الزائد رصيداً له ينتقل للشهر التالي، ولا أحد يحوّل له.
 */
export function collectToOrganizer(balances: { participantId: string; net: number }[], organizerId: string,currency="SAR"): Transfer[] {
  const {toCents,fromCents}=money(currency);
  return balances
    .filter((b) => b.participantId !== organizerId && toCents(b.net) < 0)
    .map((b) => ({ fromParticipantId: b.participantId, toParticipantId: organizerId, amount: fromCents(-toCents(b.net)) }))
    .sort((a, b) => b.amount - a.amount);
}

// ---------- ملخص مشارك واحد (لصفحة المشاركة) ----------

export interface ParticipantSummary {
  participant: Participant;
  plannedShare: number;
  actualShare: number;
  paid: number;
  net: number;
  toPay: Transfer[];
  toReceive: Transfer[];
}

export function participantSummary(bundle: EventBundle, participantId: string): ParticipantSummary | null {
  const currency=bundle.event.baseCurrency;
  const {toCents,fromCents,round2}=money(currency);
  const participant = bundle.participants.find((p) => p.id === participantId);
  if (!participant) return null;
  let plannedCents = 0;
  let actualCents = 0;
  for (const item of bundle.items) {
    const inc = includedParticipants(item, bundle.participants);
    const w = inc.map((p) => ({ id: p.id, weight: p.weight }));
    plannedCents += splitCentsByWeight(toCents(itemPlannedBase(item,currency)), w).get(participantId) ?? 0;
    if (isQattaItem(item)) {
      actualCents += splitCentsByWeight(toCents(itemActualBase(item,currency) ?? 0), w).get(participantId) ?? 0;
    }
  }
  // الاحتياطي يُوزّع بالأوزان أيضاً
  const totals = computeTotals(bundle);
  const contingencyUnits = splitCentsByWeight(toCents(totals.contingencyAmount),bundle.participants).get(participantId) ?? 0;
  const balance = computeBalances(bundle).find((b) => b.participantId === participantId);
  const transfers = computeTransfers(bundle);
  return {
    participant,
    plannedShare: fromCents(plannedCents + contingencyUnits),
    actualShare: fromCents(actualCents),
    paid: balance?.paid ?? 0,
    net: balance?.net ?? 0,
    toPay: transfers.filter((t) => t.fromParticipantId === participantId),
    toReceive: transfers.filter((t) => t.toParticipantId === participantId),
  };
}

// ---------- جدولة الدفعات والالتزامات ----------

/** عدد الأشهر المتبقية (تقريب للأعلى، بحد أدنى 1) */
export function monthsUntil(dueDate: string, today: Date = new Date()): number {
  const due = new Date(dueDate + "T00:00:00");
  if (Number.isNaN(due.getTime())) return 1;
  const days = (due.getTime() - new Date(today.toDateString()).getTime()) / 86_400_000;
  if (days <= 0) return 1;
  return Math.max(1, Math.ceil(days / 30.4375));
}

export function computeMilestones(bundle: EventBundle, today: Date = new Date()): PaymentMilestone[] {
  const currency=bundle.event.baseCurrency;
  const {round2}=money(currency);
  const todayKey = today.toISOString().slice(0, 10);
  return bundle.items
    .filter((i) => i.status !== "paid")
    .map((i) => {
      const planned = itemPlannedBase(i,currency);
      const actual = itemActualBase(i,currency) ?? 0;
      const remainingBase = Math.max(0, round2(planned - actual));
      const due = i.dueDate || bundle.event.startDate;
      const monthsLeft = due ? monthsUntil(due, today) : 1;
      return {
        itemId: i.id,
        title: i.title,
        dueDate: due,
        remainingBase,
        monthsLeft,
        monthlyInstallment: round2(remainingBase / monthsLeft),
        overdue: !!due && due < todayKey,
      };
    })
    .filter((m) => m.remainingBase > 0)
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
}

/** المبلغ الشهري الإجمالي المطلوب ادخاره حتى موعد المناسبة */
export function monthlySavingsPlan(bundle: EventBundle, today: Date = new Date()): { remaining: number; months: number; monthly: number } {
  const currency=bundle.event.baseCurrency;
  const {round2}=money(currency);
  const totals = computeTotals(bundle);
  const remaining = Math.max(0, totals.remainingBudget);
  const months = bundle.event.startDate ? monthsUntil(bundle.event.startDate, today) : 1;
  return { remaining, months, monthly: round2(remaining / months) };
}

// ---------- مدة الحدث ----------

export function eventDays(start: string | null, end: string | null): number {
  if (!start) return 1;
  const s = new Date(start + "T00:00:00").getTime();
  const e = end ? new Date(end + "T00:00:00").getTime() : s;
  if (Number.isNaN(s) || Number.isNaN(e)) return 1;
  return Math.max(1, Math.round((e - s) / 86_400_000) + 1);
}

/** Never present partial balances as a final settlement. */
export function invalidSettlementItems(bundle:EventBundle) {
  const ids=new Set(bundle.participants.map(p=>p.id));
  const active=bundle.participants.filter(p=>p.weight>0);
  return [...(bundle.carryIssues??[]),...bundle.items.filter(i=>isQattaItem(i)&&(
    !ids.has(i.paidByParticipantId!) ||
    !active.some(p=>!i.excludedParticipantIds?.includes(p.id))
  ))];
}
