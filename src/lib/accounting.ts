import { settlementItems, withIncomeAsItems } from "./income.ts";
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
  ItemPayer,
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
const decimalsCache=new Map<string,number>();
/** عدد المنازل العشرية للعملة حسب ISO 4217 (JPY=0، SAR=2، KWD=3). العملة غير المعروفة = 2 */
export function currencyDecimals(currency:string):number {
  const code=String(currency||"").toUpperCase();
  const hit=decimalsCache.get(code);
  if(hit!=null)return hit;
  let d=2;
  if(["BHD","KWD","OMR","JOD","TND","LYD","IQD"].includes(code))d=3;
  else try{
    d=new Intl.NumberFormat("en",{style:"currency",currency:code}).resolvedOptions().maximumFractionDigits??2;
  }catch{d=2}
  d=Math.max(0,Math.min(3,d));
  decimalsCache.set(code,d);
  return d;
}
export function money(currency:string) {
  const scale=10**currencyDecimals(currency);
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
  const inc = participants.filter((p) => !excluded.has(p.id) && p.weight > 0 && presentOn(p, item.dueDate));
  return inc;
}

// ---------- حضور الرحلة: وصل متأخر أو غادر بدري ----------
const isDay = (v: string | null | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
/** في الرحلات activeFrom/activeTo تاريخ يوم (الشهري يستخدمها شهورًا فما تتأثر) */
export function presentOn(p: Participant, day: string | null | undefined): boolean {
  if (!isDay(day)) return true;
  if (isDay(p.activeFrom) && day < p.activeFrom) return false;
  if (isDay(p.activeTo) && day > p.activeTo) return false;
  return true;
}
/** أيام حضور المشارك داخل الفترة، شاملة الطرفين */
export function daysPresent(p: Participant, from: string, to: string): number {
  const a = isDay(p.activeFrom) && p.activeFrom > from ? p.activeFrom : from;
  const b = isDay(p.activeTo) && p.activeTo < to ? p.activeTo : to;
  if (b < a) return 0;
  return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000) + 1;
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

/**
 * أوزان التقسيم الفعلية لبند: الأوزان العادية، أو المبالغ/النسب المخصصة كأوزان نسبية
 * حتى يبقى مجموع الحصص بالعملة الأساسية مساوياً للمبلغ تماماً.
 */
export function itemShareWeights(item: ExpenseItem, participants: Participant[]): { id: string; weight: number }[] {
  const rule = item.splitRule;
  if (rule?.byDays && isDay(rule.byDays.from) && isDay(rule.byDays.to)) {
    const { from, to } = rule.byDays;
    const excluded = new Set(item.excludedParticipantIds);
    return participants
      .filter((p) => !excluded.has(p.id) && p.weight > 0)
      .map((p) => ({ id: p.id, weight: p.weight * daysPresent(p, from, to) }))
      .filter((w) => w.weight > 0);
  }
  if (!rule || rule.mode === "weight") {
    return includedParticipants(item, participants).map((p) => ({ id: p.id, weight: p.weight }));
  }
  const excluded = new Set(item.excludedParticipantIds);
  return participants
    .filter((p) => !excluded.has(p.id))
    .map((p) => ({ id: p.id, weight: Math.max(0, Number(rule.shares[p.id]) || 0) }))
    .filter((w) => w.weight > 0);
}

/** تقسيم وحدات مبلغ (بالعملة الأساسية) على المشاركين حسب قاعدة البند */
export function splitItemUnits(item: ExpenseItem, participants: Participant[], units: number): Map<string, number> {
  return splitCentsByWeight(units, itemShareWeights(item, participants));
}

/** الدافعون الفعليون للبند. غياب payers = الدافع الوحيد */
export function itemPayers(item: ExpenseItem): ItemPayer[] {
  const list = (item.payers ?? []).filter((p) => p && p.participantId && Number(p.amount) > 0);
  if (list.length) return list;
  return item.paidByParticipantId && item.actualAmount ? [{ participantId: item.paidByParticipantId, amount: item.actualAmount }] : [];
}

/** وحدات المدفوع لكل دافع، موزعة بنسبة ما دفعه حتى يطابق المجموع المبلغ الفعلي تماماً */
export function splitPayerUnits(item: ExpenseItem, units: number): Map<string, number> {
  const payers = itemPayers(item);
  const merged = new Map<string, number>();
  for (const p of payers) merged.set(p.participantId, (merged.get(p.participantId) ?? 0) + Number(p.amount));
  // المبلغ المسترجع (سالب) له دافع أيضًا: الوزن هنا نسبة، وإشارة المبلغ تحملها units
  return splitCentsByWeight(units, [...merged].map(([id, weight]) => ({ id, weight: Math.abs(weight) })));
}

/**
 * سبب عدم صلاحية البند للتسوية، أو null.
 * المبالغ المخصصة والدافعون المتعددون يجب أن يطابق مجموعهم المبلغ بعملة البند.
 * في الاسترجاع (مبلغ سالب) تبقى الأنصبة والمبالغ موجبة، والإشارة يحملها مبلغ البند.
 */
export function itemSplitIssue(item: ExpenseItem, participants: Participant[]): string | null {
  const ids = new Set(participants.map((p) => p.id));
  const {toCents} = money(item.currency);
  const actual = item.actualAmount;
  const payers = (item.payers ?? []).filter((p) => p && Number(p.amount) > 0);
  if (actual != null && actual !== 0) {
    if (payers.length) {
      if (payers.some((p) => !ids.has(p.participantId))) return "أحد الدافعين لم يعد مشاركاً";
      const paid = payers.reduce((a, p) => a + toCents(Number(p.amount)), 0);
      if (paid !== Math.abs(toCents(actual))) return "مجموع ما دفعه الدافعون لا يساوي المبلغ الفعلي";
    } else if (item.paidByParticipantId && !ids.has(item.paidByParticipantId)) return "الدافع لم يعد مشاركاً";
  }
  const rule = item.splitRule;
  if (rule && rule.mode !== "weight") {
    const weights = itemShareWeights(item, participants);
    if (!weights.length) return "لم يُحدد نصيب لأي مشارك";
    if (Object.keys(rule.shares).some((id) => Number(rule.shares[id]) > 0 && !ids.has(id))) return "نصيب محدد لمشارك محذوف";
    if (rule.mode === "percent") {
      const total = weights.reduce((a, w) => a + Math.round(w.weight * 100), 0);
      if (total !== 10000) return "مجموع النسب لا يساوي 100%";
    } else {
      const target = actual ?? item.plannedAmount;
      const total = weights.reduce((a, w) => a + toCents(w.weight), 0);
      if (total !== Math.abs(toCents(target || 0))) return "مجموع المبالغ المحددة لا يساوي مبلغ البند";
    }
  } else if (!includedParticipants(item, participants).length && (actual || item.plannedAmount)) return "كل المشاركين مستبعدون";
  return null;
}

/** حصص كل المشاركين في بند معيّن */
export function computeItemSplits(
  item: ExpenseItem,
  participants: Participant[],
  basis: "actual" | "planned" = "actual", currency="SAR",
): ExpenseSplit[] {
  const {toCents,fromCents}=money(currency);
  const amountBase = basis === "actual" ? itemActualBase(item,currency) ?? 0 : itemPlannedBase(item,currency);
  const weights = itemShareWeights(item, participants);
  const incIds = new Set(weights.map((w) => w.id));
  const shares = splitCentsByWeight(toCents(amountBase), weights);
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

/** «كم أقدر أصرف الحين»: الميزانية ناقص المحجوز للبنود (خطتها كلها، أو المدفوع والمخطط لو زاد عنها). نفس رقم «المتاح لبنود جديدة»، والاحتياطي فوقه ما يدخل */
export interface Spendable {
  /** الميزانية قبل الاحتياطي */
  budget: number;
  reserve: number;
  paid: number;
  /** بنود مخططة ما اندفعت بعد: فلوسها محجوزة */
  unpaidPlanned: number;
  /** الفرق بين خطة البنود المدفوعة وما اندفع فيها فعلاً (موجب = وفّرت) */
  savings: number;
  /** المحجوز للبنود: الأكبر من خطة البنود كلها، ومن المدفوع مع المخطط اللي ما اندفع */
  reserved: number;
  /** كل الباقي بدون صرف = الميزانية مع الاحتياطي ناقص المدفوع */
  unspent: number;
  /** الرقم الرئيسي: تقدر تصرفه على شي جديد بدون ما تلمس الاحتياطي أو المحجوز للبنود. سالب = متجاوز */
  available: number;
}
/** «حوّل الوفر للمتاح»: البند المدفوع اللي جا أقل من خطته تصير خطته قد المدفوع، فيرجع الفرق للمتاح. بقرار المستخدم فقط */
export function releaseSavings(items: ExpenseItem[]): { items: ExpenseItem[]; changed: number } {
  let changed = 0;
  const out = items.map((i) => {
    if (i.actualAmount == null || i.actualAmount < 0 || !(i.plannedAmount != null && i.plannedAmount > i.actualAmount)) return i;
    changed++;
    return { ...i, plannedAmount: i.actualAmount };
  });
  return { items: out, changed };
}

export function spendable(bundle: EventBundle): Spendable {
  const currency = bundle.event.baseCurrency;
  const { sum, round2 } = money(currency);
  const t = computeTotals(bundle);
  const unpaid = bundle.items.filter((i) => itemActualBase(i, currency) == null);
  const paidItems = bundle.items.filter((i) => itemActualBase(i, currency) != null);
  const unpaidPlanned = sum(unpaid.map((i) => itemPlannedBase(i, currency)));
  const savings = round2(sum(paidItems.map((i) => itemPlannedBase(i, currency))) - t.actualTotal);
  const reserved = round2(Math.max(t.itemsPlanned, t.actualTotal + unpaidPlanned));
  return {
    budget: t.plannedBase,
    reserve: t.contingencyAmount,
    paid: t.actualTotal,
    unpaidPlanned,
    savings,
    reserved,
    unspent: t.remainingBudget,
    available: round2(t.plannedBase - reserved),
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
  return item.actualAmount != null && item.actualAmount !== 0 && itemPayers(item).length > 0;
}

export function computeBalances(bundle: EventBundle): ParticipantBalance[] {
  const currency=bundle.event.baseCurrency;
  const {toCents,fromCents}=money(currency);
  const { participants, settlements } = bundle;
  const items = settlementItems(bundle);
  const paid = new Map<string, number>();
  const owed = new Map<string, number>();
  const sOut = new Map<string, number>();
  const sIn = new Map<string, number>();
  const add = (m: Map<string, number>, id: string, cents: number) => m.set(id, (m.get(id) ?? 0) + cents);
  const ids = new Set(participants.map((p) => p.id));

  for (const item of items) {
    if (!isQattaItem(item)) continue;
    // البند غير الصالح لا يدخل الأرصدة جزئياً؛ يظهر في invalidSettlementItems
    if (itemSplitIssue(item, participants)) continue;
    const actualCents = toCents(itemActualBase(item,currency) ?? 0);
    const shares = splitItemUnits(item, participants, actualCents);
    if(!shares.size)continue;
    for (const [pid, c] of splitPayerUnits(item, actualCents)) add(paid, pid, c);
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
  for (const item of settlementItems(bundle)) {
    const bad = !!itemSplitIssue(item, bundle.participants);
    const planRule = item.splitRule?.mode === "amount" && item.actualAmount != null ? { ...item, splitRule: null } : item;
    plannedCents += splitItemUnits(planRule, bundle.participants, toCents(itemPlannedBase(item,currency))).get(participantId) ?? 0;
    if (isQattaItem(item) && !bad) {
      actualCents += splitItemUnits(item, bundle.participants, toCents(itemActualBase(item,currency) ?? 0)).get(participantId) ?? 0;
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
  return [...(bundle.carryIssues??[]),...settlementItems(bundle).filter(i=>isQattaItem(i)&&!!itemSplitIssue(i,bundle.participants))];
}

// ---------- حذف مشارك بأمان ----------

/** ما يربط المشارك بالحسابات: بنود دفعها، تحويلات، أنصبة مخصصة */
export function participantLinks(source: EventBundle, participantId: string) {
  const bundle = source.income ? { ...source, items: [...source.items, ...source.income] } : source;
  const paidItems = bundle.items.filter((i) => itemPayers(i).some((p) => p.participantId === participantId));
  const settlements = bundle.settlements.filter((s) => s.fromParticipantId === participantId || s.toParticipantId === participantId);
  const customShares = bundle.items.filter((i) => i.splitRule && i.splitRule.mode !== "weight" && Number(i.splitRule.shares[participantId]) > 0);
  const owedItems = bundle.items.filter((i) => isQattaItem(i) && computeItemSplits(i, bundle.participants, "actual", bundle.event.baseCurrency).some((s) => s.participantId === participantId && s.amountBase !== 0));
  return { paidItems, settlements, customShares, owedItems, linked: paidItems.length + settlements.length + customShares.length + owedItems.length > 0 };
}

/**
 * حذف مشارك دون أن تتغير حسابات الآخرين:
 * غير المرتبط بأي مبلغ يُحذف، والمرتبط يبقى بحصة صفر في البنود الجديدة
 * مع حفظ مدفوعاته وتحويلاته وأنصبته السابقة. النتيجة تذكر ما حدث.
 */
export function removeParticipantSafely(bundle: EventBundle, participantId: string): { bundle: EventBundle; mode: "deleted" | "retired" } {
  return withIncomeAsItems(bundle, (all) => removeParticipantSafelyItems(all, participantId));
}
function removeParticipantSafelyItems(bundle: EventBundle, participantId: string): { bundle: EventBundle; mode: "deleted" | "retired" } {
  if (!participantLinks(bundle, participantId).linked) {
    return {
      mode: "deleted",
      bundle: {
        ...bundle,
        participants: bundle.participants.filter((p) => p.id !== participantId),
        items: bundle.items.map((i) => ({
          ...i,
          excludedParticipantIds: i.excludedParticipantIds.filter((x) => x !== participantId),
          ...(i.splitRule && participantId in i.splitRule.shares
            ? { splitRule: { ...i.splitRule, shares: Object.fromEntries(Object.entries(i.splitRule.shares).filter(([k]) => k !== participantId)) } }
            : {}),
        })),
      },
    };
  }
  // وزن صفر وحده يعيد توزيع البنود المدفوعة على الباقين، لذلك نجمّد أنصبة البنود
  // المدفوعة التي يشارك فيها كمبالغ محددة، ثم نجعل وزنه صفراً للبنود الجديدة.
  const now = new Date().toISOString();
  const items = bundle.items.map((i) => {
    if (i.splitRule && i.splitRule.mode !== "weight") return i;
    const amount = i.actualAmount;
    if (amount == null || amount === 0) return i;
    const inc = includedParticipants(i, bundle.participants);
    if (!inc.some((p) => p.id === participantId)) return i;
    const {toCents, fromCents} = money(i.currency);
    const units = splitCentsByWeight(toCents(amount), inc.map((p) => ({ id: p.id, weight: p.weight })));
    return { ...i, splitRule: { mode: "amount" as const, shares: Object.fromEntries([...units].map(([k, v]) => [k, fromCents(v)])) }, updatedAt: now };
  });
  return {
    mode: "retired",
    bundle: {
      ...bundle,
      items,
      // يختفي من قائمة المشاركين، ويبقى في الحسابات عشان مبالغه المسجلة ما تضيع
      participants: bundle.participants.map((p) => (p.id === participantId ? { ...p, weight: 0, removedAt: p.removedAt ?? now } : p)),
    },
  };
}

// ---------- حذف مشارك مع اختيار مصير حصته ----------

export type ShareOnRemove = "spread" | "paid" | "pending";

/** رصيد المشارك الحالي (موجب = له، سالب = عليه) بالعملة الأساسية */
export function participantNet(bundle: EventBundle, participantId: string): number {
  return computeBalances(bundle).find((b) => b.participantId === participantId)?.net ?? 0;
}

/**
 * يوزّع نصيب المشارك في البنود على الباقين ثم يحذفه:
 * بالأوزان يُستبعد من البند، وبالمبالغ أو النسب يُقسم نصيبه على أنصبة الباقين بنفس نسبهم.
 * البنود التي دفعها تبقى باسمه (يبقى بحصة صفر حتى لا تضيع مدفوعاته).
 */
export function spreadParticipantShare(bundle: EventBundle, participantId: string): { bundle: EventBundle; mode: "deleted" | "retired" } {
  return withIncomeAsItems(bundle, (all) => spreadParticipantShareItems(all, participantId));
}
function spreadParticipantShareItems(bundle: EventBundle, participantId: string): { bundle: EventBundle; mode: "deleted" | "retired" } {
  const now = new Date().toISOString();
  const items = bundle.items.map((i) => {
    if (i.excludedParticipantIds.includes(participantId)) return i;
    const rule = i.splitRule;
    if (!rule || rule.mode === "weight") {
      const inc = includedParticipants(i, bundle.participants);
      if (!inc.some((p) => p.id === participantId) || inc.length < 2) return i;
      return { ...i, excludedParticipantIds: [...i.excludedParticipantIds, participantId], updatedAt: now };
    }
    const mine = Number(rule.shares[participantId]) || 0;
    if (mine <= 0) return i;
    const rest = itemShareWeights(i, bundle.participants).filter((w) => w.id !== participantId);
    if (!rest.length) return i;
    const shares: Record<string, number> = Object.fromEntries(Object.entries(rule.shares).filter(([k]) => k !== participantId));
    if (rule.mode === "percent") {
      const extra = splitCentsByWeight(Math.round(mine * 100), rest);
      for (const w of rest) shares[w.id] = (Math.round(w.weight * 100) + (extra.get(w.id) ?? 0)) / 100;
    } else {
      const { toCents, fromCents } = money(i.currency);
      const extra = splitCentsByWeight(toCents(mine), rest);
      for (const w of rest) shares[w.id] = fromCents(toCents(w.weight) + (extra.get(w.id) ?? 0));
    }
    return { ...i, splitRule: { ...rule, shares }, updatedAt: now };
  });
  return removeParticipantSafely({ ...bundle, items }, participantId);
}

/**
 * يسجّل ما عليه كمدفوع: تحويلات مؤكدة منه للدائنين تصفّي رصيده، ثم يُخرج بحصة صفر.
 * يرجّع null إذا ما عليه شيء أو التسوية غير جاهزة (بند تقسيمه ناقص).
 */
export function settleParticipantShare(bundle: EventBundle, participantId: string, newId: () => string): { bundle: EventBundle; mode: "deleted" | "retired"; amount: number } | null {
  if (invalidSettlementItems(bundle).length) return null;
  const transfers = computeTransfers(bundle).filter((t) => t.fromParticipantId === participantId && t.amount > 0);
  if (!transfers.length) return null;
  const at = new Date().toISOString();
  const added = transfers.map((t) => ({
    id: newId(),
    eventId: bundle.event.id,
    fromParticipantId: t.fromParticipantId,
    toParticipantId: t.toParticipantId,
    amount: t.amount,
    completedAt: at,
    confirmation: "confirmed" as const,
    confirmedAt: at,
    note: "سُجّلت حصته مدفوعة عند حذفه",
  }));
  const r = removeParticipantSafely({ ...bundle, settlements: [...bundle.settlements, ...added] }, participantId);
  const { toCents, fromCents } = money(bundle.event.baseCurrency);
  return { ...r, amount: fromCents(transfers.reduce((a, t) => a + toCents(t.amount), 0)) };
}

/** Budget still available for new plans, excluding the emergency reserve. */
export function plannerRoom(bundle: EventBundle): number {
  const cur = bundle.event.baseCurrency;
  const {sum,round2} = money(cur);
  const totals = computeTotals(bundle);
  // Honor both the original plan and actual costs plus outstanding commitments.
  const committed = sum(bundle.items.map(i => {
    const actual = itemActualBase(i,cur);
    if (i.status === "paid" && actual != null) return actual;
    return Math.max(itemPlannedBase(i,cur), actual ?? 0);
  }));
  return Math.max(0, round2(totals.plannedBase - Math.max(totals.itemsPlanned, committed)));
}

/** المبلغ المقترح لتوزيع جديد. من غير ميزانية كلية لا يوجد متاح: الباقي من المخطط موزّع على بنوده أصلًا، وتوزيعه ثانية يكرره */
export function plannerBudget(bundle: EventBundle): number | null {
  return bundle.event.budgetMode === "top_down" ? plannerRoom(bundle) || null : null;
}

export interface BudgetParts {
  paid: number;
  booked: number;
  planned: number;
  /** نفس plannerRoom: المتاح لبنود جديدة دون الاحتياطي */
  free: number;
  /** موجب: وفر من بنود دُفعت بأقل من المخطط. سالب: زيادة عن الميزانية */
  rest: number;
  reserve: number;
  /** مجموع الأجزاء كلها */
  total: number;
}

/** يقسم الميزانية إلى أجزاء مجموعها يساوي الإجمالي تمامًا */
export function budgetParts(bundle: EventBundle): BudgetParts {
  const cur = bundle.event.baseCurrency;
  const { sum, round2 } = money(cur);
  const t = computeTotals(bundle);
  const left = (i: ExpenseItem) => (i.status === "paid" && i.actualAmount != null ? 0 : Math.max(0, round2(itemPlannedBase(i, cur) - (itemActualBase(i, cur) ?? 0))));
  const booked = sum(bundle.items.filter((i) => i.status !== "planned").map(left));
  const planned = sum(bundle.items.filter((i) => i.status === "planned").map(left));
  const free = plannerRoom(bundle);
  return { paid: t.actualTotal, booked, planned, free, rest: round2(t.plannedBase - t.actualTotal - booked - planned - free), reserve: t.contingencyAmount, total: t.plannedWithContingency };
}

export function fitsPlannerRoom(bundle: EventBundle, rows: ExpenseItem[]): boolean {
  if (bundle.event.budgetMode !== "top_down" || !bundle.event.totalBudget) return true;
  const cur = bundle.event.baseCurrency;
  return money(cur).sum(rows.map(i => Math.max(itemPlannedBase(i,cur),itemActualBase(i,cur) ?? 0))) <= plannerRoom(bundle);
}
