// ============================================================
// محرك التخطيط الشهري: حسابات الشهر والجيوب والإقفال.
// الرصيد لا يُخزّن أبداً: يُحسب من التحويلات المنفذة، فلا يختلف عن السجل.
// كل الحسابات بالهللات. كل الدوال نقية حتى تُختبر بسهولة.
// ============================================================

import type {
  Household,
  HouseholdMember,
  LineKind,
  MemberRole,
  MoneyLine,
  MoneyMonth,
  MoneyTransfer,
  PlanBundle,
  Pocket,
  PocketKind,
  SavingRule,
  TransferReason,
} from "../types/plan.ts";
import type { Profile } from "../types/budget.ts";
import { fromCents, toCents } from "./accounting.ts";
import { nowIso, uuid } from "./ids.ts";
import { addMonths, isMonthKey, monthKeyOf } from "./monthly.ts";

const sumC = (xs: number[]): number => xs.reduce((a, x) => a + toCents(x), 0);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// ---------- الأدوار ----------

export function memberFor(plan: Pick<PlanBundle, "members">, profile: Profile): HouseholdMember | null {
  return (
    plan.members.find((m) => m.profileId === profile.id) ??
    plan.members.find((m) => !!m.phoneNormalized && m.phoneNormalized === profile.phoneNormalized) ??
    null
  );
}

export function roleOf(plan: Pick<PlanBundle, "members" | "household">, profile: Profile): MemberRole | null {
  if (plan.household.ownerId === profile.id) return "manager";
  return memberFor(plan, profile)?.role ?? null;
}

export const canEdit = (role: MemberRole | null): boolean => role === "manager" || role === "member";
export const isManager = (role: MemberRole | null): boolean => role === "manager";

// ---------- الشهور ----------

export function newMoneyMonth(householdId: string, key: string): MoneyMonth {
  return { householdId, key, status: "open", closedAt: null, closedBy: null, reopenedAt: null, reopenedBy: null };
}

/** مفاتيح الشهور مرتبة. بدون شهور محفوظة: الشهر الحالي */
export function planMonthKeys(plan: Pick<PlanBundle, "months" | "lines">, today: Date = new Date()): string[] {
  const keys = new Set<string>();
  for (const m of plan.months) if (isMonthKey(m.key)) keys.add(m.key);
  for (const l of plan.lines) if (isMonthKey(l.monthKey)) keys.add(l.monthKey);
  if (keys.size === 0) keys.add(monthKeyOf(today));
  return [...keys].sort();
}

export function monthOf(plan: Pick<PlanBundle, "months" | "household">, key: string): MoneyMonth {
  return plan.months.find((m) => m.key === key) ?? newMoneyMonth(plan.household.id, key);
}

export const isClosed = (plan: Pick<PlanBundle, "months" | "household">, key: string): boolean => monthOf(plan, key).status === "closed";

// ---------- الجيوب ----------

export const doneTransfers = (plan: Pick<PlanBundle, "transfers">): MoneyTransfer[] => plan.transfers.filter((t) => t.status === "done");

export function pocketBalance(plan: Pick<PlanBundle, "transfers">, pocketId: string): number {
  let c = 0;
  for (const t of doneTransfers(plan)) {
    if (t.toKind === "pocket" && t.toRef === pocketId) c += toCents(t.amount);
    if (t.fromKind === "pocket" && t.fromRef === pocketId) c -= toCents(t.amount);
  }
  return fromCents(c);
}

export function pocketOfKind(plan: Pick<PlanBundle, "pockets">, kind: PocketKind): Pocket | null {
  return plan.pockets.find((p) => p.kind === kind && !p.ownerId) ?? null;
}

export function pocketHistory(plan: Pick<PlanBundle, "transfers">, pocketId: string): MoneyTransfer[] {
  return plan.transfers
    .filter((t) => (t.toKind === "pocket" && t.toRef === pocketId) || (t.fromKind === "pocket" && t.fromRef === pocketId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ---------- حسابات الشهر ----------

export interface KindTotals {
  planned: number;
  actual: number;
  /** أسطر لم يصل/لم يُدفع مبلغها بعد */
  pending: number;
}

export interface MonthTotals {
  income: KindTotals;
  fixed: KindTotals;
  variable: KindTotals;
  /** مجموع المصروف الفعلي (ثابت + متغير) */
  spent: number;
  /** المخطط للادخار حسب نسب الطوارئ والاستثمار */
  savingPlanned: number;
  /** ما حُوّل فعلاً من الشهر لجيوب الادخار */
  saved: number;
  /** رصيد مرحّل من شهر سابق (سالب = عجز مرحّل) */
  carryIn: number;
  /** ما رُحّل من هذا الشهر للشهر التالي */
  carryOut: number;
  /** سحوبات من الجيوب لهذا الشهر */
  fromPockets: number;
  /** كل ما خرج من الشهر للجيوب (ادخار + إقفال + أخرى) */
  toPockets: number;
  /** ما مُوّل من الشهر لأحداث */
  toEvents: number;
  /** المتبقي الفعلي الآن */
  remaining: number;
  /** المتبقي حسب الخطة: المتوقع ناقص المخطط والادخار */
  plannedRemaining: number;
  /** صافي ما جاء من الشهور السابقة: موجب فائض، سالب عجز */
  prevCarry: number;
  /** صافي ما خرج للشهور التالية عند الإقفال: موجب فائض مرحّل، سالب عجز مرحّل */
  nextCarry: number;
}

function kindTotals(lines: MoneyLine[], hidden: PlanBundle["hidden"], key: string, kind: LineKind): KindTotals {
  const own = lines.filter((l) => l.monthKey === key && l.kind === kind);
  const h = hidden.filter((x) => x.monthKey === key && x.kind === kind);
  return {
    planned: fromCents(sumC(own.map((l) => l.planned)) + sumC(h.map((x) => x.planned))),
    actual: fromCents(sumC(own.map((l) => l.actual ?? 0)) + sumC(h.map((x) => x.actual))),
    pending: own.filter((l) => l.actual == null).length,
  };
}

export function savingAmount(rule: SavingRule, incomeBase: number): number {
  if (!rule || !(rule.value > 0)) return 0;
  return rule.mode === "amount" ? fromCents(toCents(rule.value)) : fromCents(Math.round((toCents(incomeBase) * rule.value) / 100));
}

/** أساس نسب الادخار: الدخل الواصل، أو المتوقع قبل وصوله */
export function incomeBase(t: Pick<MonthTotals, "income">): number {
  return t.income.actual > 0 ? t.income.actual : t.income.planned;
}

export function monthTotals(plan: PlanBundle, key: string): MonthTotals {
  const income = kindTotals(plan.lines, plan.hidden, key, "income");
  const fixed = kindTotals(plan.lines, plan.hidden, key, "fixed");
  const variable = kindTotals(plan.lines, plan.hidden, key, "variable");
  const base = incomeBase({ income });
  const savingPlanned = fromCents(
    toCents(savingAmount(plan.household.settings.emergency, base)) + toCents(savingAmount(plan.household.settings.investment, base)),
  );

  let carryIn = 0, carryOut = 0, fromPockets = 0, toPockets = 0, toEvents = 0, saved = 0, prevCarry = 0, nextCarry = 0;
  for (const t of doneTransfers(plan)) {
    const c = toCents(t.amount);
    const fromThis = t.fromKind === "month" && t.fromRef === key;
    const toThis = t.toKind === "month" && t.toRef === key;
    if (!fromThis && !toThis) continue;
    if (fromThis && toThis) continue;
    if (t.fromKind === "month" && t.toKind === "month") {
      const other = (fromThis ? t.toRef : t.fromRef) ?? "";
      if (other < key) prevCarry += toThis ? c : -c;
      else nextCarry += fromThis ? c : -c;
    }
    if (toThis) {
      if (t.fromKind === "month") carryIn += c;
      else if (t.fromKind === "pocket") fromPockets += c;
      else if (t.fromKind === "event" || t.fromKind === "external") fromPockets += c;
    } else {
      if (t.toKind === "month") {
        // ترحيل عجز من الشهر التالي يظهر كخروج منه ودخول لهذا الشهر؛ هنا هذا الشهر هو المصدر
        carryOut += c;
      } else if (t.toKind === "pocket") {
        toPockets += c;
        if (t.reason === "saving") saved += c;
      } else toEvents += c;
    }
  }
  const spentC = toCents(fixed.actual) + toCents(variable.actual);
  const remaining = toCents(income.actual) + carryIn + fromPockets - spentC - toPockets - carryOut - toEvents;
  const plannedRemaining = toCents(income.planned) + carryIn - toCents(fixed.planned) - toCents(variable.planned) - toCents(savingPlanned);
  return {
    income,
    fixed,
    variable,
    spent: fromCents(spentC),
    savingPlanned,
    saved: fromCents(saved),
    carryIn: fromCents(carryIn),
    carryOut: fromCents(carryOut),
    fromPockets: fromCents(fromPockets),
    toPockets: fromCents(toPockets),
    toEvents: fromCents(toEvents),
    remaining: fromCents(remaining),
    plannedRemaining: fromCents(plannedRemaining),
    prevCarry: fromCents(prevCarry),
    nextCarry: fromCents(nextCarry),
  };
}

/**
 * ما على الشهر حتى نهايته: الثابت الذي لم يُدفع، والباقي من سقوف المتغير، ثم الحر بعدهما وبعد الادخار المخطط.
 * دخل لم يصل بعد يُحسب، وإلا ظهر أول الشهر عجزًا قبل نزول الراتب.
 */
export function monthAhead(plan: PlanBundle, key: string): { fixed: number; variable: number; saving: number; income: number; free: number } {
  const t = monthTotals(plan, key);
  const own = plan.lines.filter((l) => l.monthKey === key);
  const hidden = plan.hidden.filter((h) => h.monthKey === key);
  const waiting = (kind: LineKind) =>
    sumC(own.filter((l) => l.kind === kind && l.actual == null).map((l) => l.planned)) + sumC(hidden.filter((h) => h.kind === kind).map((h) => Math.max(0, h.planned - h.actual)));
  const fixed = waiting("fixed");
  const income = waiting("income");
  const variable =
    sumC(own.filter((l) => l.kind === "variable").map((l) => Math.max(0, l.planned - (l.actual ?? 0)))) + sumC(hidden.filter((h) => h.kind === "variable").map((h) => Math.max(0, h.planned - h.actual)));
  const saving = Math.max(0, toCents(t.savingPlanned) - toCents(t.saved));
  return { fixed: fromCents(fixed), variable: fromCents(variable), saving: fromCents(saving), income: fromCents(income), free: fromCents(toCents(t.remaining) + income - fixed - variable - saving) };
}

/**
 * «كم أقدر أصرف لين الراتب»: الموجود الآن + الدخل اللي باقي يوصل هذا الشهر، ناقص الثابت اللي ما اندفع والادخار المخطط.
 * سقوف المتغير داخلة فيه لأنها صرف. الأيام لين يوم الراتب (من سطر الدخل)، وإلا لين آخر الشهر.
 */
export function untilPayday(plan: PlanBundle, key: string, today: Date = new Date()): { spendable: number; days: number; daily: number; payday: number | null } {
  const a = monthAhead(plan, key);
  const spendable = fromCents(toCents(a.free) + toCents(a.variable));
  const day = today.getDate();
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const paydays = plan.lines.filter((l) => l.monthKey === key && l.kind === "income" && l.day != null).map((l) => Math.min(l.day as number, lastDay));
  const upcoming = paydays.filter((d) => d > day).sort((x, y) => x - y)[0];
  const payday = upcoming ?? (paydays.length ? Math.min(...paydays) : null);
  let days: number;
  if (upcoming != null) days = upcoming - day;
  else if (payday != null) {
    const nextLast = new Date(today.getFullYear(), today.getMonth() + 2, 0).getDate();
    days = lastDay - day + Math.min(payday, nextLast);
  } else days = lastDay - day + 1;
  days = Math.max(1, days);
  return { spendable, days, daily: spendable > 0 ? Math.floor((spendable / days) * 100) / 100 : 0, payday };
}

// ---------- دفعات الادخار ----------

export interface SavingStatus {
  pocket: Pocket | null;
  rule: SavingRule;
  suggested: number;
  done: number;
}

export function savingStatus(plan: PlanBundle, key: string, kind: "emergency" | "investment"): SavingStatus {
  const pocket = pocketOfKind(plan, kind);
  const rule = plan.household.settings[kind];
  const t = monthTotals(plan, key);
  const suggested = savingAmount(rule, incomeBase(t));
  const done = pocket
    ? fromCents(
        sumC(
          doneTransfers(plan)
            .filter((x) => x.reason === "saving" && x.fromKind === "month" && x.fromRef === key && x.toKind === "pocket" && x.toRef === pocket.id)
            .map((x) => x.amount),
        ),
      )
    : 0;
  return { pocket, rule, suggested, done };
}

// ---------- بناء التحويلات ----------

export interface TransferDraft {
  fromKind: MoneyTransfer["fromKind"];
  fromRef: string | null;
  toKind: MoneyTransfer["toKind"];
  toRef: string | null;
  amount: number;
  suggested?: number | null;
  reason: TransferReason;
  note?: string | null;
  monthKey?: string | null;
  status?: MoneyTransfer["status"];
}

export function makeTransfer(plan: Pick<PlanBundle, "household" | "pockets">, actorId: string, d: TransferDraft): MoneyTransfer {
  const touched = [d.fromKind === "pocket" ? d.fromRef : null, d.toKind === "pocket" ? d.toRef : null].flatMap((id) => plan.pockets.find((p) => p.id === id) ?? []);
  // حركة تمس فائضًا مشتركًا لازم يشوفها كل البيت، وإلا اختلف رصيده بينهم وما وصل الطلب للمدير
  const personal = touched.some((p) => !p.ownerId) ? null : (touched[0]?.ownerId ?? null);
  return {
    id: uuid(),
    householdId: plan.household.id,
    fromKind: d.fromKind,
    fromRef: d.fromRef,
    toKind: d.toKind,
    toRef: d.toRef,
    suggested: d.suggested == null ? null : fromCents(toCents(d.suggested)),
    amount: fromCents(toCents(d.amount)),
    status: d.status ?? "done",
    reason: d.reason,
    note: d.note?.trim() || null,
    monthKey: d.monthKey ?? null,
    createdBy: actorId,
    createdAt: nowIso(),
    decidedBy: null,
    decidedAt: null,
    privateTo: personal,
  };
}

// ---------- إقفال الشهر ----------

export interface CloseChoice {
  /** متبقي موجب: كم يذهب للخزينة (الباقي يُرحّل للشهر القادم) */
  toTreasury?: number;
  /** متبقي سالب: كم يُسحب من الخزينة (الباقي عجز يُرحّل للشهر القادم) */
  fromTreasury?: number;
}

export interface ClosePlan {
  remaining: number;
  treasury: Pocket | null;
  treasuryBalance: number;
  /** المقترح: كل المتبقي للخزينة، أو سد كل العجز منها بقدر رصيدها */
  suggestedTreasury: number;
  /** ما سيُرحّل للشهر القادم (موجب = فائض، سالب = عجز) */
  carry: number;
  amount: number;
}

export function closePreview(plan: PlanBundle, key: string, choice: CloseChoice): ClosePlan {
  const remaining = monthTotals(plan, key).remaining;
  const treasury = pocketOfKind(plan, "treasury");
  const treasuryBalance = treasury ? pocketBalance(plan, treasury.id) : 0;
  if (remaining >= 0) {
    const suggested = treasury ? remaining : 0;
    const amount = treasury ? clamp(choice.toTreasury ?? suggested, 0, remaining) : 0;
    return { remaining, treasury, treasuryBalance, suggestedTreasury: suggested, amount, carry: fromCents(toCents(remaining) - toCents(amount)) };
  }
  const deficit = -remaining;
  const cap = treasury ? Math.max(0, Math.min(deficit, treasuryBalance)) : 0;
  const amount = clamp(choice.fromTreasury ?? cap, 0, cap);
  return { remaining, treasury, treasuryBalance, suggestedTreasury: cap, amount, carry: -fromCents(toCents(deficit) - toCents(amount)) };
}

/** تحويلات الإقفال وحالة الشهر الجديدة. كل تحويل يحفظ المقترح والمختار */
export function buildClose(plan: PlanBundle, key: string, choice: CloseChoice, actorId: string): { transfers: MoneyTransfer[]; month: MoneyMonth } {
  const p = closePreview(plan, key, choice);
  const next = addMonths(key, 1);
  const transfers: MoneyTransfer[] = [];
  if (p.remaining >= 0) {
    if (p.treasury && p.amount > 0) {
      transfers.push(makeTransfer(plan, actorId, { fromKind: "month", fromRef: key, toKind: "pocket", toRef: p.treasury.id, amount: p.amount, suggested: p.suggestedTreasury, reason: "close", monthKey: key }));
    }
    if (p.carry > 0) {
      transfers.push(makeTransfer(plan, actorId, { fromKind: "month", fromRef: key, toKind: "month", toRef: next, amount: p.carry, suggested: fromCents(toCents(p.remaining) - toCents(p.suggestedTreasury)), reason: "rollover", monthKey: key }));
    }
  } else {
    if (p.treasury && p.amount > 0) {
      transfers.push(makeTransfer(plan, actorId, { fromKind: "pocket", fromRef: p.treasury.id, toKind: "month", toRef: key, amount: p.amount, suggested: p.suggestedTreasury, reason: "withdraw", note: "سد عجز الشهر", monthKey: key }));
    }
    if (p.carry < 0) {
      // العجز يُحمَّل على الشهر التالي: تحويل من الشهر التالي إلى هذا الشهر
      transfers.push(makeTransfer(plan, actorId, { fromKind: "month", fromRef: next, toKind: "month", toRef: key, amount: -p.carry, suggested: fromCents(-toCents(p.remaining) - toCents(p.suggestedTreasury)), reason: "rollover", note: "عجز مرحّل", monthKey: key }));
    }
  }
  const month: MoneyMonth = { ...monthOf(plan, key), status: "closed", closedAt: nowIso(), closedBy: actorId };
  return { transfers, month };
}

export function reopen(plan: PlanBundle, key: string, actorId: string): MoneyMonth {
  return { ...monthOf(plan, key), status: "open", reopenedAt: nowIso(), reopenedBy: actorId };
}

/** ما يمنع الموافقة على طلب سحب بهذا المبلغ، أو null */
export function requestIssue(plan: PlanBundle, r: MoneyTransfer, amount: number | null): "amount" | "balance" | "closed" | null {
  if (!amount || amount <= 0) return "amount";
  if (r.fromKind === "pocket" && r.fromRef && toCents(amount) > toCents(pocketBalance(plan, r.fromRef))) return "balance";
  if ([[r.fromKind, r.fromRef], [r.toKind, r.toRef]].some(([k, ref]) => k === "month" && !!ref && isClosed(plan, ref))) return "closed";
  return null;
}

/**
 * ما يمنع حفظ حركات جديدة على أحدث نسخة من الخطة: رصيد فائض ما يكفي، أو شهر أُقفل.
 * النسخة المعروضة قد تكون قديمة إذا سُجلت حركة من جهاز آخر، فتُستدعى بعد إعادة القراءة.
 */
export function transfersIssue(plan: PlanBundle, ts: MoneyTransfer[]): "balance" | "closed" | null {
  const ids = new Set(ts.map((t) => t.id));
  const rest = { transfers: plan.transfers.filter((t) => !ids.has(t.id)) };
  const pockets = new Set(ts.flatMap((t) => (t.fromKind === "pocket" && t.fromRef ? [t.fromRef] : [])));
  for (const id of pockets) {
    const out = ts.reduce((n, t) => n + (t.fromKind === "pocket" && t.fromRef === id ? toCents(t.amount) : 0), 0);
    if (out > toCents(pocketBalance(rest, id))) return "balance";
  }
  const months = ts.flatMap((t) => [t.fromKind === "month" ? t.fromRef : null, t.toKind === "month" ? t.toRef : null]);
  return months.some((m) => !!m && isClosed(plan, m)) ? "closed" : null;
}

/** ما يمنع إعادة فتح الشهر: إلغاء إقفاله يغيّر رصيد شهر تالٍ مقفل، أو يسحب من الخزينة مبلغًا صُرف منها */
export function reopenIssue(plan: PlanBundle, key: string): "next" | "treasury" | null {
  const ts = closeTransfersOf(plan, key).filter((t) => t.status === "done");
  const next = addMonths(key, 1);
  if (isClosed(plan, next) && ts.some((t) => t.reason === "rollover")) return "next";
  const treasury = pocketOfKind(plan, "treasury");
  const ids = new Set(ts.map((t) => t.id));
  if (treasury && ts.some((t) => t.reason === "close") && pocketBalance({ transfers: plan.transfers.filter((t) => !ids.has(t.id)) }, treasury.id) < 0) return "treasury";
  return null;
}

/** إعادة فتح الشهر تلغي تحويلات إقفاله حتى يُقفل من جديد بأرقامه الجديدة */
export function closeTransfersOf(plan: PlanBundle, key: string): MoneyTransfer[] {
  return plan.transfers.filter(
    (t) =>
      t.monthKey === key &&
      (t.reason === "close" || t.reason === "rollover" || (t.reason === "withdraw" && t.note === "سد عجز الشهر")),
  );
}

// ---------- بدء شهر جديد ----------

/** آخر شهر قبل المفتاح فيه أسطر */
function sourceMonth(plan: PlanBundle, key: string): string | null {
  const before = planMonthKeys(plan).filter((k) => k < key && plan.lines.some((l) => l.monthKey === k));
  return before.length ? before[before.length - 1] : null;
}

/** ملاحظة أسطر حصص المصاريف المشتركة: تنحسب من جديد كل شهر فلا تنتقل */
export const SHARED_SHARE_NOTE = "من المصاريف المشتركة";

/** سقف مصروف شهري (بقالة، بنزين…) ينتقل للشهر الجديد بنفس السقف والصرف يبدأ من صفر. المصروف المفرد بلا سقف وحصص المشتركة ما تنتقل */
export function isCarriedCap(l: MoneyLine): boolean {
  return l.kind === "variable" && l.planned > 0 && l.note !== SHARED_SHARE_NOTE;
}

/** سقوف شهر سابق ما انتقلت لهذا الشهر (شهر بدأ قبل ما تنتقل السقوف تلقائيًا) */
export function missingCaps(plan: PlanBundle, key: string): MoneyLine[] {
  const here = plan.lines.filter((l) => l.monthKey === key);
  if (!here.length) return [];
  const src = planMonthKeys(plan).filter((k) => k < key && plan.lines.some((l) => l.monthKey === k && isCarriedCap(l))).pop();
  if (!src) return [];
  const have = new Set(here.map((l) => l.seriesId ?? l.id));
  const titles = new Set(here.filter((l) => l.kind === "variable").map((l) => l.title.trim()));
  return plan.lines.filter((l) => l.monthKey === src && isCarriedCap(l) && !have.has(l.seriesId ?? l.id) && !titles.has(l.title.trim()));
}

/** نسخ سطر لشهر آخر: المبلغ المخطط يبقى والفعلي فارغ */
export function copyLineTo(plan: PlanBundle, l: MoneyLine, key: string, ts = nowIso()): MoneyLine {
  const series = l.seriesId ?? l.id;
  const planned = (plan.household.settings.lineDefaults ?? {})[series] ?? l.planned;
  return { ...l, id: uuid(), monthKey: key, planned, actual: null, seriesId: series, createdAt: ts, updatedAt: ts };
}

/** الأسطر المتكررة وسقوف المصاريف الشهرية تُنسخ للشهر الجديد بمبالغها المخططة، والمبلغ الفعلي فارغ */
export function startMonth(plan: PlanBundle, key: string): { month: MoneyMonth; lines: MoneyLine[] } {
  const src = sourceMonth(plan, key);
  const existing = new Set(plan.lines.filter((l) => l.monthKey === key && l.seriesId).map((l) => l.seriesId));
  const defaults = plan.household.settings.lineDefaults ?? {};
  const ts = nowIso();
  const lines = src
    ? plan.lines
        .filter((l) => l.monthKey === src && (l.recurring || isCarriedCap(l)) && !existing.has(l.seriesId ?? l.id))
        .map((l) => {
          const series = l.seriesId ?? l.id;
          const planned = defaults[series] ?? l.planned;
          return { ...l, id: uuid(), monthKey: key, planned, actual: null, seriesId: series, createdAt: ts, updatedAt: ts };
        })
    : [];
  return { month: plan.months.find((m) => m.key === key) ?? newMoneyMonth(plan.household.id, key), lines };
}

/** تعديل مبلغ سطر متكرر «من هذا الشهر وما بعده»: يعيد نسخ الشهور التالية المفتوحة */
export function futureCopies(plan: PlanBundle, line: MoneyLine): MoneyLine[] {
  const series = line.seriesId ?? line.id;
  return plan.lines.filter(
    (l) => l.id !== line.id && (l.seriesId ?? l.id) === series && l.monthKey > line.monthKey && !isClosed(plan, l.monthKey),
  );
}

export function newLine(plan: Pick<PlanBundle, "household">, ownerId: string, input: Partial<MoneyLine> & { kind: LineKind; monthKey: string; title: string }): MoneyLine {
  const ts = nowIso();
  const id = uuid();
  return {
    id,
    householdId: plan.household.id,
    monthKey: input.monthKey,
    kind: input.kind,
    title: input.title.trim() || "سطر",
    planned: fromCents(toCents(input.planned ?? 0)),
    actual: input.actual == null ? null : fromCents(toCents(input.actual)),
    ownerId: input.ownerId ?? ownerId,
    isPrivate: !!input.isPrivate,
    recurring: input.recurring ?? input.kind !== "variable",
    seriesId: input.seriesId ?? id,
    day: input.day ?? null,
    note: input.note ?? null,
    createdAt: ts,
    updatedAt: ts,
  };
}

// ---------- ملخصات ----------

export interface MemberShare {
  ownerId: string;
  income: number;
  spent: number;
}

/** نصيب كل فرد من الدخل والمصاريف (الأسطر الخاصة لغيرك لا تُنسب لأحد) */
export function memberShares(plan: PlanBundle, key: string): MemberShare[] {
  const map = new Map<string, { i: number; s: number }>();
  for (const l of plan.lines) {
    if (l.monthKey !== key) continue;
    const v = toCents(l.actual ?? (l.kind === "income" ? 0 : 0));
    const cur = map.get(l.ownerId) ?? { i: 0, s: 0 };
    if (l.kind === "income") cur.i += v;
    else cur.s += v;
    map.set(l.ownerId, cur);
  }
  return [...map.entries()].map(([ownerId, v]) => ({ ownerId, income: fromCents(v.i), spent: fromCents(v.s) })).sort((a, b) => b.income + b.spent - (a.income + a.spent));
}

export interface YearRow {
  key: string;
  income: number;
  spent: number;
  saved: number;
  remaining: number;
  closed: boolean;
}

export function yearSummary(plan: PlanBundle, year: number): { rows: YearRow[]; income: number; spent: number; saved: number } {
  const rows: YearRow[] = [];
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${String(m).padStart(2, "0")}`;
    const known = plan.lines.some((l) => l.monthKey === key) || plan.months.some((x) => x.key === key);
    if (!known) continue;
    const t = monthTotals(plan, key);
    rows.push({ key, income: t.income.actual, spent: t.spent, saved: t.toPockets, remaining: t.remaining, closed: isClosed(plan, key) });
  }
  const tot = (f: (r: YearRow) => number) => fromCents(sumC(rows.map(f)));
  return { rows, income: tot((r) => r.income), spent: tot((r) => r.spent), saved: tot((r) => r.saved) };
}

// ---------- إقفال السنة ----------

export function isYearClosed(plan: Pick<PlanBundle, "household">, year: number | string): boolean {
  return !!plan.household.settings.closedYears?.[String(year)];
}

export interface YearClosePreview {
  /** شهور مسجلة في السنة وما انقفلت بعد */
  openMonths: string[];
  /** آخر شهر مسجل في السنة: عليه تُسجل تحويلات التوزيع */
  lastKey: string | null;
  /** صافي ما دخل الخزينة خلال السنة (إقفالات الشهور ناقص السحوبات منها) */
  treasuryGrowth: number;
  treasuryBalance: number;
  /** المقترح: يكمّل نقص هدف الطوارئ أول، والباقي للاستثمار */
  toEmergency: number;
  toInvestment: number;
}

const inYear = (t: MoneyTransfer, year: number) =>
  (isMonthKey(t.monthKey) ? t.monthKey : t.createdAt.slice(0, 7)).startsWith(`${year}-`);

export function yearClosePreview(plan: PlanBundle, year: number): YearClosePreview {
  const { rows } = yearSummary(plan, year);
  const treasury = pocketOfKind(plan, "treasury");
  const emergency = pocketOfKind(plan, "emergency");
  const investment = pocketOfKind(plan, "investment");
  let growth = 0;
  if (treasury) {
    for (const t of doneTransfers(plan)) {
      if (!inYear(t, year)) continue;
      if (t.toKind === "pocket" && t.toRef === treasury.id) growth += toCents(t.amount);
      if (t.fromKind === "pocket" && t.fromRef === treasury.id) growth -= toCents(t.amount);
    }
  }
  const balance = treasury ? toCents(pocketBalance(plan, treasury.id)) : 0;
  const pool = Math.max(0, Math.min(growth, balance));
  const gap = emergency?.goal ? Math.max(0, toCents(emergency.goal) - toCents(pocketBalance(plan, emergency.id))) : 0;
  const toE = emergency ? Math.min(pool, gap) : 0;
  const toI = investment ? pool - toE : 0;
  return {
    openMonths: rows.filter((r) => !r.closed).map((r) => r.key),
    lastKey: rows.length ? rows[rows.length - 1].key : null,
    treasuryGrowth: fromCents(growth),
    treasuryBalance: fromCents(balance),
    toEmergency: fromCents(toE),
    toInvestment: fromCents(toI),
  };
}

/** يقفل السنة: ينقل المبالغ المختارة من الخزينة ويسجّل الإقفال في إعدادات البيت */
export function buildYearClose(
  plan: PlanBundle,
  year: number,
  amounts: { toEmergency: number; toInvestment: number },
  actorId: string,
): { household: Household; transfers: MoneyTransfer[] } {
  const p = yearClosePreview(plan, year);
  const treasury = pocketOfKind(plan, "treasury");
  const transfers: MoneyTransfer[] = [];
  const room = { c: treasury ? toCents(pocketBalance(plan, treasury.id)) : 0 };
  const move = (kind: "emergency" | "investment", amount: number, suggested: number) => {
    const to = pocketOfKind(plan, kind);
    const c = Math.min(Math.max(0, toCents(amount)), room.c);
    if (!treasury || !to || c <= 0) return;
    room.c -= c;
    transfers.push(
      makeTransfer(plan, actorId, {
        fromKind: "pocket",
        fromRef: treasury.id,
        toKind: "pocket",
        toRef: to.id,
        amount: fromCents(c),
        suggested,
        reason: "move",
        note: `إقفال سنة ${year}`,
        monthKey: p.lastKey,
      }),
    );
  };
  move("emergency", amounts.toEmergency, p.toEmergency);
  move("investment", amounts.toInvestment, p.toInvestment);
  const closedYears = {
    ...(plan.household.settings.closedYears ?? {}),
    [String(year)]: { at: nowIso(), by: actorId, transferIds: transfers.map((t) => t.id) },
  };
  return { household: { ...plan.household, settings: { ...plan.household.settings, closedYears } }, transfers };
}

/** يفتح السنة من جديد ويرجّع تحويلات التوزيع اللي سواها الإقفال */
export function reopenYear(plan: PlanBundle, year: number): { household: Household; transferIds: string[] } {
  const closedYears = { ...(plan.household.settings.closedYears ?? {}) };
  const rec = closedYears[String(year)];
  delete closedYears[String(year)];
  const ids = (rec?.transferIds ?? []).filter((id) => plan.transfers.some((t) => t.id === id));
  return { household: { ...plan.household, settings: { ...plan.household.settings, closedYears } }, transferIds: ids };
}

/** اقتراح هدف الطوارئ: دخل 3 أشهر حسب آخر شهر */
export function emergencyGoalHint(plan: PlanBundle, months = 3): number {
  const keys = planMonthKeys(plan);
  const last = keys[keys.length - 1];
  return fromCents(toCents(monthTotals(plan, last).income.planned) * months);
}

// Compare only visible, non-private expenses. A missing month is not zero spending.
type TrendLine=Pick<MoneyLine,"kind"|"title"|"actual"|"monthKey"|"isPrivate"|"householdId">;
export function spendingAlerts(lines:TrendLine[],key:string,householdId:string){
 const months=[key,...[1,2,3].map(n=>addMonths(key,-n))];
 const groups=new Map<string,{title:string;totals:number[]}>();
 for(const line of lines){
  const index=months.indexOf(line.monthKey);
  if(index<0||line.householdId!==householdId||line.isPrivate||line.kind==="income"||line.actual==null||line.actual<=0)continue;
  const title=line.title.trim().replace(/\s+/g," ");
  if(!title)continue;
  const id=line.kind+":"+title.toLowerCase();
  const entry=groups.get(id)??{title,totals:[0,0,0,0]};
  entry.totals[index]+=toCents(line.actual);
  groups.set(id,entry);
 }
 return [...groups.values()].flatMap(({title,totals})=>{
  const [current,...previous]=totals;
  if(previous.some(n=>n===0))return [];
  const typical=previous.sort((a,b)=>a-b)[1];
  if(current*2<typical*3)return [];
  return [{title,current:fromCents(current),typical:fromCents(typical),increase:fromCents(current-typical)}];
 }).sort((a,b)=>b.increase-a.increase);
}

/**
 * الالتزامات الثابتة (اشتراكات، إيجار، أقساط) غير المدفوعة في الشهر الحالي:
 * المتأخرة (يومها مضى) والقريبة (خلال 7 أيام). الأسطر الخاصة لا تظهر لغير أصحابها أصلًا.
 */
export function upcomingFixed(lines:{kind:string;monthKey:string;day:number|null;actual:number|null;planned:number;title:string;id:string}[],key:string,today:number,window=7){
 return lines
  .filter(l=>l.monthKey===key&&l.kind==="fixed"&&l.actual==null&&l.day!=null&&l.day<=today+window&&l.planned>0)
  .map(l=>({id:l.id,title:l.title,amount:l.planned,day:l.day as number,late:(l.day as number)<today}))
  .sort((a,b)=>a.day-b.day);
}

/**
 * فرص التوفير للشهر (بلا ذكاء اصطناعي، من أرقام الأسرة نفسها، والأسطر الخاصة مستبعدة):
 * - recurring: الالتزامات الثابتة المتكررة وكلفتها السنوية، لمراجعة الاشتراكات.
 * - overCap: مصروف متغيّر تجاوز سقفه في شهرين على الأقل من آخر ثلاثة أشهر مكتملة.
 * - trim: أكبر مصروف متغيّر في الشهر وما يوفّره خفضه 10٪ في السنة.
 */
export function savingTips(lines: (TrendLine & Pick<MoneyLine, "planned" | "recurring">)[], key: string, householdId: string) {
 const own=lines.filter(l=>l.householdId===householdId&&!l.isPrivate);
 const norm=(s:string)=>s.trim().replace(/\s+/g," ");
 const recurring=own.filter(l=>l.monthKey===key&&l.kind==="fixed"&&l.recurring&&l.planned>0)
  .map(l=>({title:norm(l.title),monthly:l.planned,yearly:fromCents(toCents(l.planned)*12)}))
  .sort((a,b)=>b.yearly-a.yearly);
 const recurringYearly=fromCents(recurring.reduce((s,r)=>s+toCents(r.yearly),0));
 const past=[1,2,3].map(n=>addMonths(key,-n));
 const over=new Map<string,{title:string;months:number;excess:number}>();
 for(const l of own){
  if(l.kind!=="variable"||!past.includes(l.monthKey)||l.actual==null||!(l.planned>0)||l.actual<=l.planned)continue;
  const title=norm(l.title);const id=title.toLowerCase();
  const e=over.get(id)??{title,months:0,excess:0};
  e.months++;e.excess=fromCents(toCents(e.excess)+toCents(l.actual)-toCents(l.planned));
  over.set(id,e);
 }
 const overCap=[...over.values()].filter(e=>e.months>=2).sort((a,b)=>b.excess-a.excess);
 const variable=own.filter(l=>l.monthKey===key&&l.kind==="variable"&&(l.actual??0)>0).sort((a,b)=>(b.actual??0)-(a.actual??0))[0];
 const trim=variable?{title:norm(variable.title),actual:variable.actual as number,yearly:fromCents(Math.round(toCents(variable.actual as number)*0.1)*12)}:null;
 return {recurring,recurringYearly,overCap,trim,count:(recurring.length?1:0)+overCap.length+(trim?1:0)};
}
