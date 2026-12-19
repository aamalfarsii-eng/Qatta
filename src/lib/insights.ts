// ============================================================
// التحليل الذكي عبر كل الحسابات: يبني ملخص أرقام صغيرًا من الأحداث
// والمشاريع ومصروف البيت والفواتير، ليُرسل للذكاء الاصطناعي.
// لا أسماء أشخاص ولا أرقام جوالات ولا أسماء محلات: أرقام وأسماء الأحداث فقط.
// ============================================================

import type { CategoryKey, EventBundle, EventType } from "../types/budget.ts";
import { CATEGORY_KEYS } from "../types/budget.ts";
import type { PlanBundle } from "../types/plan.ts";
import { computeCategoryBreakdown, computeTotals, money } from "./accounting.ts";
import { monthTotals, planMonthKeys } from "./plan.ts";

export const INSIGHT_LIMITS = { events: 20, months: 6, bills: 6, name: 40 } as const;

export type EventStatus = "upcoming" | "ongoing" | "done" | "undated";

export interface EventDigest {
  name: string;
  kind: EventType;
  currency: string;
  status: EventStatus;
  /** أول شهر للحدث YYYY-MM أو null */
  month: string | null;
  days: number | null;
  people: number;
  planned: number;
  actual: number;
  /** الفعلي ناقص المخطط (موجب = تجاوز) */
  over: number;
  cats: { key: CategoryKey; name: string; planned: number; actual: number }[];
}

export interface HomeMonth {
  month: string;
  income: number;
  fixed: number;
  fixedPlanned: number;
  variable: number;
  variablePlanned: number;
  saved: number;
}

export interface BillMonth {
  month: string;
  currency: string;
  total: number;
  count: number;
}

export interface CategoryTotal {
  currency: string;
  key: CategoryKey;
  name: string;
  planned: number;
  actual: number;
}

export interface InsightDigest {
  today: string;
  events: EventDigest[];
  /** مجموع كل الأحداث لكل تصنيف وعملة: حتى لا يحسبها النموذج بنفسه */
  categories: CategoryTotal[];
  home: { currency: string; months: HomeMonth[] } | null;
  bills: BillMonth[];
}

const dayNum = (d: string) => Date.parse(d + "T00:00:00Z") / 86400000;

export function eventStatus(start: string | null, end: string | null, today: string): EventStatus {
  if (!start) return end && end < today ? "done" : "undated";
  if (start > today) return "upcoming";
  if (end && end < today) return "done";
  return "ongoing";
}

/** اسم الحدث للنموذج: بلا أسطر جديدة ولا رموز تحكم، وبحد أقصى للطول */
export function cleanName(name: string): string {
  const flat = name.replace(/[\u0000-\u001f\u007f<>{}]/g, " ").replace(/\s+/g, " ").trim();
  return [...flat].slice(0, INSIGHT_LIMITS.name).join("") || "—";
}

export function eventDigest(bundle: EventBundle, today: string): EventDigest {
  const e = bundle.event;
  const { round2 } = money(e.baseCurrency);
  const totals = computeTotals(bundle);
  const cats = computeCategoryBreakdown(bundle)
    .filter((c) => c.planned || c.actual)
    .map((c) => ({ key: c.key, name: cleanName(c.name), planned: c.planned, actual: c.actual }))
    .sort((a, b) => CATEGORY_KEYS.indexOf(a.key) - CATEGORY_KEYS.indexOf(b.key));
  const days = e.startDate && e.endDate && e.endDate >= e.startDate ? Math.round(dayNum(e.endDate) - dayNum(e.startDate)) + 1 : null;
  return {
    name: cleanName(e.name),
    kind: e.type,
    currency: e.baseCurrency,
    status: eventStatus(e.startDate, e.endDate, today),
    month: e.startDate ? e.startDate.slice(0, 7) : null,
    days,
    people: bundle.participants.length,
    planned: totals.plannedWithContingency,
    actual: totals.actualTotal,
    over: round2(totals.actualTotal - totals.plannedWithContingency),
    cats,
  };
}

export function categoryTotals(events: EventDigest[]): CategoryTotal[] {
  const map = new Map<string, CategoryTotal>();
  for (const e of events) {
    const { round2 } = money(e.currency);
    for (const c of e.cats) {
      const id = e.currency + ":" + c.key;
      const cur = map.get(id) ?? { currency: e.currency, key: c.key, name: c.name, planned: 0, actual: 0 };
      cur.planned = round2(cur.planned + c.planned);
      cur.actual = round2(cur.actual + c.actual);
      map.set(id, cur);
    }
  }
  return [...map.values()].sort((a, b) => a.currency.localeCompare(b.currency) || CATEGORY_KEYS.indexOf(a.key) - CATEGORY_KEYS.indexOf(b.key));
}

/** مصروف البيت: آخر ستة أشهر حتى الشهر الحالي (بلا أسماء الأسطر) */
export function homeDigest(plan: PlanBundle, today: string): { currency: string; months: HomeMonth[] } {
  const now = today.slice(0, 7);
  const keys = planMonthKeys(plan).filter((k) => k <= now).slice(-INSIGHT_LIMITS.months);
  return {
    currency: plan.household.currency,
    months: keys.map((k) => {
      const t = monthTotals(plan, k);
      return { month: k, income: t.income.actual, fixed: t.fixed.actual, fixedPlanned: t.fixed.planned, variable: t.variable.actual, variablePlanned: t.variable.planned, saved: t.toPockets };
    }),
  };
}

/** فواتير الأرشيف: مجموع وعدد لكل شهر وعملة، آخر ستة أشهر فيها فواتير */
export function billMonths(rows: { date: string; amount: string; currency: string }[]): BillMonth[] {
  const map = new Map<string, BillMonth>();
  for (const r of rows) {
    const month = /^\d{4}-\d{2}/.test(r.date) ? r.date.slice(0, 7) : null;
    const amount = Number(String(r.amount).replace(/[,\s٬]/g, ""));
    const currency = /^[A-Z]{3}$/.test(r.currency) ? r.currency : "SAR";
    if (!month || !Number.isFinite(amount) || amount <= 0) continue;
    const id = month + ":" + currency;
    const cur = map.get(id) ?? { month, currency, total: 0, count: 0 };
    cur.total = money(currency).round2(cur.total + amount);
    cur.count += 1;
    map.set(id, cur);
  }
  const months = [...new Set([...map.values()].map((m) => m.month))].sort().slice(-INSIGHT_LIMITS.bills);
  return [...map.values()].filter((m) => months.includes(m.month)).sort((a, b) => a.month.localeCompare(b.month) || a.currency.localeCompare(b.currency));
}

/** يختار أحدث الأحداث (المؤرشفة تُحسب تاريخًا مفيدًا) */
export function pickEvents<T extends { updatedAt: string; plannedTotal: number; actualTotal: number }>(list: T[]): T[] {
  return list
    .filter((e) => e.plannedTotal > 0 || e.actualTotal > 0)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, INSIGHT_LIMITS.events);
}

export function buildDigest(input: {
  today: string;
  bundles: EventBundle[];
  home?: { currency: string; months: HomeMonth[] } | null;
  bills?: { date: string; amount: string; currency: string }[];
}): InsightDigest {
  const events = input.bundles.slice(0, INSIGHT_LIMITS.events).map((b) => eventDigest(b, input.today));
  const homeMonths = (input.home?.months ?? []).filter((m) => m.income || m.fixed || m.variable || m.fixedPlanned || m.variablePlanned).slice(-INSIGHT_LIMITS.months);
  return {
    today: input.today,
    events,
    categories: categoryTotals(events),
    home: input.home && homeMonths.length ? { currency: input.home.currency, months: homeMonths } : null,
    bills: billMonths(input.bills ?? []),
  };
}

export const hasData = (d: InsightDigest): boolean => d.events.length > 0 || !!d.home || d.bills.length > 0;

// ---------- الرد ----------

export type InsightTone = "good" | "warn" | "tip";
export interface InsightPoint {
  tone: InsightTone;
  title: string;
  detail: string;
}
export interface InsightResult {
  headline: string;
  points: InsightPoint[];
}

/** يتحقق من رد الخادم قبل عرضه أو حفظه */
export function toResult(raw: unknown): InsightResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.headline !== "string" || !Array.isArray(r.points)) return null;
  const points = r.points
    .filter((p): p is InsightPoint => !!p && typeof p === "object" && ["good", "warn", "tip"].includes((p as InsightPoint).tone) && typeof (p as InsightPoint).title === "string" && typeof (p as InsightPoint).detail === "string")
    .slice(0, 6)
    .map((p) => ({ tone: p.tone, title: p.title.trim(), detail: p.detail.trim() }))
    .filter((p) => p.title);
  const headline = r.headline.trim();
  return headline && points.length ? { headline, points } : null;
}
