// «نبض حِسبة»: أهم ما يحتاج انتباه المستخدم الآن، من البيانات الموجودة فقط.
// كل بطاقة تخص شيئًا واحدًا بعملته هو: لا نجمع ميزانية مشروع مع فلوس شخصية، ولا عملتين في رقم واحد.
// لا طلبات شبكة هنا ولا ذكاء اصطناعي: دالة صافية تُختبر وحدها.

import type { EventSummary, EventType } from "../types/budget.ts";
import { isFinished } from "./finished.ts";

/** مجموعات البطاقات التي يقدر المستخدم يخفيها من «تخصيص» */
export type PulseGroup = "pays" | "settle" | "budget" | "projects" | "warranty" | "house" | "insights";
export const PULSE_GROUPS: PulseGroup[] = ["pays", "settle", "budget", "projects", "warranty", "house", "insights"];

export type PulseKind = "overdue" | "pay" | "settle" | "over" | "near" | "review" | "late" | "warranty" | "house-over" | "house-near";
export type PulseTone = "danger" | "attention" | "calm";

export interface PulseItem {
  key: string;
  kind: PulseKind;
  group: PulseGroup;
  tone: PulseTone;
  /** العنصر الذي تفتحه البطاقة. بلا معرّف: الفواتير أو مصروف البيت */
  eventId?: string;
  eventType?: EventType;
  name: string;
  /** عنوان الدفعة أو المنتج */
  what?: string;
  count?: number;
  amount?: number;
  currency?: string;
  date?: string | null;
  /** نسبة المصروف من الميزانية */
  pct?: number;
}

export interface PulseWarranty { billId: string; product: string; vendor: string; until: string; days: number }
export interface PulseHouse { name: string; currency: string; spent: number; available: number; remaining: number }

/** نافذة الدفعات القادمة في النبض */
export const PAY_WINDOW_DAYS = 30;
/** من هذه النسبة نقول إن الميزانية قاربت تنفد */
export const NEAR_RATIO = 0.85;
const MAX_PAYS = 5;

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
const TONE_RANK: Record<PulseTone, number> = { danger: 0, attention: 1, calm: 2 };

export function pulseItems(
  events: EventSummary[],
  today: string,
  opts: { warranties?: PulseWarranty[]; house?: PulseHouse | null; hidden?: ReadonlySet<PulseGroup> } = {},
): PulseItem[] {
  const out: PulseItem[] = [];
  const pays: PulseItem[] = [];
  for (const e of events) {
    if (e.archivedAt) continue;
    const base = { eventId: e.id, eventType: e.type, name: e.name, currency: e.baseCurrency };
    if (e.due?.overdue) {
      out.push({ ...base, key: `overdue:${e.id}`, kind: "overdue", group: "pays", tone: "danger", count: e.due.overdue, amount: e.due.amount, date: e.due.next });
    }
    for (const p of e.pays ?? []) {
      const d = daysBetween(today, p.date);
      if (d < 0 || d > PAY_WINDOW_DAYS) continue;
      pays.push({ ...base, key: `pay:${e.id}:${p.date}:${p.title}`, kind: "pay", group: "pays", tone: d <= 7 ? "attention" : "calm", what: p.title, amount: p.amount, date: p.date });
    }
    if (e.moves && e.type !== "project" && e.type !== "monthly" && e.participantCount > 1) {
      out.push({ ...base, key: `settle:${e.id}`, kind: "settle", group: "settle", tone: e.unsettled ? "attention" : "calm", count: e.moves });
    }
    const live = !isFinished(e, today);
    if (live && e.type !== "monthly" && !e.running && e.plannedTotal > 0) {
      const ratio = e.actualTotal / e.plannedTotal;
      const pct = Math.round(ratio * 100);
      if (e.actualTotal - e.plannedTotal > 0.004) {
        out.push({ ...base, key: `over:${e.id}`, kind: "over", group: "budget", tone: "danger", amount: e.actualTotal - e.plannedTotal, pct });
      } else if (ratio >= NEAR_RATIO) {
        out.push({ ...base, key: `near:${e.id}`, kind: "near", group: "budget", tone: "attention", amount: e.plannedTotal - e.actualTotal, pct });
      }
    }
    const st = e.projectStats;
    if (live && st) {
      if (st.late) out.push({ ...base, key: `late:${e.id}`, kind: "late", group: "projects", tone: "danger", count: st.late });
      if (st.review) out.push({ ...base, key: `review:${e.id}`, kind: "review", group: "projects", tone: "attention", count: st.review });
    }
  }
  pays.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  out.push(...pays.slice(0, MAX_PAYS));
  for (const w of opts.warranties ?? []) {
    out.push({ key: `warranty:${w.billId}:${w.product}:${w.until}`, kind: "warranty", group: "warranty", tone: w.days <= 7 ? "attention" : "calm", name: w.product, what: w.vendor, date: w.until, count: w.days });
  }
  const h = opts.house;
  if (h) {
    if (h.remaining < -0.004) {
      out.push({ key: "house", kind: "house-over", group: "house", tone: "danger", name: h.name, amount: -h.remaining, currency: h.currency });
    } else if (h.available > 0 && h.spent / h.available >= NEAR_RATIO) {
      out.push({ key: "house", kind: "house-near", group: "house", tone: "attention", name: h.name, amount: h.remaining, currency: h.currency, pct: Math.round((h.spent / h.available) * 100) });
    }
  }
  const hidden = opts.hidden;
  return out
    .filter((i) => !hidden?.has(i.group))
    .sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone] || (a.date ?? "9999").localeCompare(b.date ?? "9999"));
}

/** مجموع المستحق لكل عملة على حدة، لسطر الملخص. لا يُجمع عملتان أبدًا */
export function dueByCurrency(items: PulseItem[]): { currency: string; amount: number }[] {
  const sums = new Map<string, number>();
  for (const i of items) {
    if ((i.kind !== "pay" && i.kind !== "overdue") || !i.currency || !i.amount) continue;
    sums.set(i.currency, (sums.get(i.currency) ?? 0) + i.amount);
  }
  return [...sums].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => b.amount - a.amount);
}

/** ما يحتاج تصرفًا الآن (ليس للعلم فقط) */
export const needsAction = (items: PulseItem[]) => items.filter((i) => i.tone !== "calm").length;

const GROUP_ORDER: PulseGroup[] = ["pays", "projects", "settle", "budget", "house", "warranty"];
export const GROUP_LABELS: Record<PulseGroup, string> = { pays: "دفعات قادمة", projects: "موافقات ومهام", settle: "تحويلات للتسوية", budget: "الميزانية", house: "مصروف البيت", warranty: "الضمانات", insights: "التحليل" };

/** البطاقات في قسمين: المستعجل (عدّه هو الرقم اللي فوق) وللعلم، وكل قسم مجمّع حسب النوع */
export function pulseSections(items: PulseItem[]): { urgent: boolean; count: number; groups: { group: PulseGroup; items: PulseItem[] }[] }[] {
  const part = (urgent: boolean) => {
    const list = items.filter((i) => (i.tone !== "calm") === urgent);
    const groups = GROUP_ORDER.map((group) => ({ group, items: list.filter((i) => i.group === group) })).filter((g) => g.items.length);
    return { urgent, count: list.length, groups };
  };
  return [part(true), part(false)].filter((s) => s.count > 0);
}

const HIDDEN_KEY = "hisba-pulse-hidden";
export function readHiddenGroups(store: Pick<Storage, "getItem"> | null = typeof window === "undefined" ? null : window.localStorage): Set<PulseGroup> {
  try {
    const raw = JSON.parse(store?.getItem(HIDDEN_KEY) ?? "[]");
    return new Set((Array.isArray(raw) ? raw : []).filter((g): g is PulseGroup => PULSE_GROUPS.includes(g)));
  } catch {
    return new Set();
  }
}
export function writeHiddenGroups(groups: Set<PulseGroup>, store: Pick<Storage, "setItem"> | null = typeof window === "undefined" ? null : window.localStorage): void {
  try {
    store?.setItem(HIDDEN_KEY, JSON.stringify([...groups]));
  } catch {
    /* التخزين ممنوع: يبقى الاختيار للجلسة */
  }
}

/** اختصارات يختارها المستخدم بنفسه من «تخصيص»: ما يطلع شي منها إلا باختياره */
export type PulseShortcut = "house" | "shared";
export const PULSE_SHORTCUTS: PulseShortcut[] = ["house", "shared"];
const SHORTCUTS_KEY = "hisba-pulse-shortcuts";
export function readShortcuts(store: Pick<Storage, "getItem"> | null = typeof window === "undefined" ? null : window.localStorage): PulseShortcut[] {
  try {
    const raw = JSON.parse(store?.getItem(SHORTCUTS_KEY) ?? "[]");
    return PULSE_SHORTCUTS.filter((k) => Array.isArray(raw) && raw.includes(k));
  } catch {
    return [];
  }
}
export function writeShortcuts(list: PulseShortcut[], store: Pick<Storage, "setItem"> | null = typeof window === "undefined" ? null : window.localStorage): void {
  try { store?.setItem(SHORTCUTS_KEY, JSON.stringify(list)); } catch { /* التخزين ممتلئ أو ممنوع */ }
}

/** أهم n بطاقات للرئيسية: المستعجل أول بنفس ترتيب الأقسام، والباقي يطلع عند «عرض الكل» */
export function pulseTop(items: PulseItem[], n = 3): { sections: ReturnType<typeof pulseSections>; hidden: number } {
  const all = pulseSections(items);
  let left = n;
  const sections = [] as ReturnType<typeof pulseSections>;
  for (const sec of all) {
    if (left <= 0) break;
    const groups = [] as typeof sec.groups;
    for (const g of sec.groups) {
      if (left <= 0) break;
      const take = g.items.slice(0, left);
      left -= take.length;
      groups.push({ group: g.group, items: take });
    }
    sections.push({ urgent: sec.urgent, count: groups.reduce((s, g) => s + g.items.length, 0), groups });
  }
  return { sections, hidden: items.length - (n - left) };
}

export interface ActiveAccount {
  id: string;
  name: string;
  type: EventType;
  currency: string;
  /** الرقم الأهم: المتبقي من الميزانية، أو صافي الشهر للمشروع القائم */
  value: number;
  label: "المتبقي" | "متجاوز" | "صافي الشهر" | "المصروف";
  /** نسبة المصروف من الميزانية، أو الإنجاز للمشروع */
  pct: number | null;
  pctLabel: "مصروف" | "إنجاز";
  updatedAt: string;
}

/** حساباتك النشطة: الأحداث والمشاريع اللي ما خلصت، آخر ما تعدّل أول */
export function activeAccounts(events: EventSummary[], today: string, n = 4): ActiveAccount[] {
  return events
    .filter((e) => !e.archivedAt && e.type !== "monthly" && !isFinished(e, today) && !e.projectStats?.restricted)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, n)
    .map((e) => {
      const base = { id: e.id, name: e.name, type: e.type, currency: e.baseCurrency, updatedAt: e.updatedAt };
      const progress = e.projectStats?.progress;
      if (e.running) return { ...base, value: e.running.net, label: "صافي الشهر" as const, pct: progress ?? null, pctLabel: "إنجاز" as const };
      if (e.plannedTotal <= 0) return { ...base, value: e.actualTotal, label: "المصروف" as const, pct: progress ?? null, pctLabel: "إنجاز" as const };
      const left = e.plannedTotal - e.actualTotal;
      const spentPct = Math.round((e.actualTotal / e.plannedTotal) * 100);
      return progress != null
        ? { ...base, value: Math.abs(left), label: left < -0.004 ? "متجاوز" as const : "المتبقي" as const, pct: progress, pctLabel: "إنجاز" as const }
        : { ...base, value: Math.abs(left), label: left < -0.004 ? "متجاوز" as const : "المتبقي" as const, pct: spentPct, pctLabel: "مصروف" as const };
    });
}

/** «آخر العمليات»: آخر المبالغ اللي اندفعت أو رجعت في الأحداث والمشاريع، الأحدث أول. كل مبلغ بعملة حدثه */
export interface RecentOp { id: string; eventId: string; eventName: string; title: string; amount: number; currency: string; at: string; type: EventType }
export function recentOps(bundles: { event: { id: string; name: string; type: EventType; baseCurrency: string }; items: { id: string; title: string; actualAmount: number | null; exchangeRate?: number; updatedAt: string }[] }[], n = 5): RecentOp[] {
  return bundles
    .flatMap((b) => b.items.filter((i) => i.actualAmount != null && i.actualAmount !== 0).map((i) => ({
      id: i.id, eventId: b.event.id, eventName: b.event.name, title: i.title, type: b.event.type,
      amount: Math.round((i.actualAmount as number) * (i.exchangeRate || 1) * 100) / 100, currency: b.event.baseCurrency, at: i.updatedAt,
    })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, n);
}
