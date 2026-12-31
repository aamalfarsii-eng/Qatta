// مساعد السفر الذكي: تنظيف الخطة اللي يرجعها الذكاء الاصطناعي وتحويلها لبنود
// (منطق خالص بدون شبكة، عشان يتجرّب في الاختبارات)

import type { BudgetEvent, CategoryKey, ExpenseItem } from "../types/budget.ts";
import { CATEGORY_KEYS } from "../types/budget.ts";
import { round2 } from "./accounting.ts";
import { createItem } from "./factory.ts";
import { TRAVEL_NOTE } from "./suggested.ts";

export interface TravelRequest {
  destination: string;
  startDate: string | null;
  endDate: string | null;
  travelers: number;
  budget: number | null;
  currency: string;
  notes: string;
  skip: CategoryKey[];
}

export interface PlanPlace {
  name: string;
  lat: number | null;
  lng: number | null;
}

/** دقة السعر: مباشر من موقع الحجز ورابطه معه، أو لنفس التواريخ والعدد، أو أقل سعر معلن، أو تقدير */
export type PriceKind = "live" | "dated" | "from" | "estimate";
/** ما يجوز للنموذج كتابته. «live» يضعه الخادم وحده (lib/hotelPrices) */
export const PRICE_KINDS: PriceKind[] = ["dated", "from", "estimate"];
export const PRICE_KIND_LABELS: Record<PriceKind, string> = { live: "سعر مباشر وقت إعداد الخطة", dated: "سعر لنفس التواريخ", from: "يبدأ من هذا السعر", estimate: "سعر تقديري" };

export interface PlanItem {
  id: string;
  title: string;
  categoryKey: CategoryKey;
  /** المبلغ للمجموعة كاملة بعملة الحدث */
  amount: number;
  place: PlanPlace | null;
  sourceName: string | null;
  sourceUrl: string | null;
  note: string | null;
  /** غير موجود في الخطط المحفوظة قبل إضافته */
  priceKind?: PriceKind;
}

export interface PlanDay {
  day: number;
  date: string | null;
  title: string;
  items: PlanItem[];
}

export interface TravelPlan {
  summary: string;
  currency: string;
  /** تاريخ قراءة الأسعار (YYYY-MM-DD) */
  checkedOn: string;
  /** حجوزات الرحلة كاملة: طيران، فندق للمدة، تأمين */
  fixed: PlanItem[];
  days: PlanDay[];
  tips: string[];
  /** صورة الخريطة (data URL) إذا كان Mapbox مفعّل */
  mapImage?: string | null;
}

export const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const str = (v: unknown, max = 200): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
const strOrNull = (v: unknown, max = 200): string | null => str(v, max) || null;

/** رابط مصدر آمن: http أو https فقط */
export function safeUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function cleanItem(raw: unknown, id: string, skip: Set<CategoryKey>): PlanItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = str(r.title, 120);
  const amount = round2(Math.max(0, num(r.amount)));
  const categoryKey = (CATEGORY_KEYS as readonly string[]).includes(r.categoryKey as string)
    ? (r.categoryKey as CategoryKey)
    : "supplies";
  if (!title || skip.has(categoryKey)) return null;
  const placeName = str(r.place, 120);
  const sourceUrl = safeUrl(r.sourceUrl);
  const kind = PRICE_KINDS.find((k) => k === r.priceKind);
  return {
    id,
    title,
    categoryKey,
    amount,
    place: placeName ? { name: placeName, lat: null, lng: null } : null,
    sourceName: strOrNull(r.sourceName, 80),
    sourceUrl,
    note: strOrNull(r.note, 200),
    // سعر بلا صفحة مصدر لا يُعرض كأنه مؤكد
    ...(kind && amount > 0 ? { priceKind: sourceUrl ? kind : ("estimate" as const) } : {}),
  };
}

/** ينظف ناتج الأداة submit_plan: يحذف الفاضي والسالب، يرتب الأيام، ويثبت العملة والتاريخ */
export function normalizeTravelPlan(
  raw: unknown,
  opts: { currency: string; today: string; skip?: CategoryKey[] },
): TravelPlan {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const skip = new Set(opts.skip ?? []);
  const fixed = (Array.isArray(r.fixed) ? r.fixed : [])
    .map((it, i) => cleanItem(it, `f${i}`, skip))
    .filter((x): x is PlanItem => !!x);
  const days = (Array.isArray(r.days) ? r.days : [])
    .map((d, di): PlanDay | null => {
      if (!d || typeof d !== "object") return null;
      const dd = d as Record<string, unknown>;
      const items = (Array.isArray(dd.items) ? dd.items : [])
        .map((it, i) => cleanItem(it, `d${di}-${i}`, skip))
        .filter((x): x is PlanItem => !!x);
      const day = Math.max(1, Math.round(num(dd.day) || di + 1));
      return { day, date: isDate(dd.date) ? dd.date : null, title: str(dd.title, 80) || `اليوم ${day}`, items };
    })
    .filter((d): d is PlanDay => !!d && (d.items.length > 0 || !!d.title))
    .sort((a, b) => a.day - b.day);
  const tips = (Array.isArray(r.tips) ? r.tips : []).map((t) => str(t, 200)).filter(Boolean).slice(0, 6);
  return {
    summary: str(r.summary, 600),
    currency: opts.currency,
    checkedOn: opts.today,
    fixed,
    days,
    tips,
  };
}

export function allItems(plan: TravelPlan): PlanItem[] {
  return [...plan.fixed, ...plan.days.flatMap((d) => d.items)];
}

export function planTotal(plan: TravelPlan): number {
  return round2(allItems(plan).reduce((s, i) => s + i.amount, 0));
}

/** توزيع الميزانية من الأسعار الحقيقية بدل النسب الثابتة */
export function splitByCategory(plan: TravelPlan): { categoryKey: CategoryKey; amount: number; share: number }[] {
  const total = planTotal(plan);
  const sums = new Map<CategoryKey, number>();
  for (const it of allItems(plan)) sums.set(it.categoryKey, (sums.get(it.categoryKey) ?? 0) + it.amount);
  return CATEGORY_KEYS.filter((k) => (sums.get(k) ?? 0) > 0)
    .map((k) => {
      const amount = round2(sums.get(k) ?? 0);
      return { categoryKey: k, amount, share: total > 0 ? Math.round((amount / total) * 100) : 0 };
    })
    .sort((a, b) => b.amount - a.amount);
}

export function dayTotal(day: PlanDay): number {
  return round2(day.items.reduce((s, i) => s + i.amount, 0));
}

/** كل الأماكن اللي لها اسم، بدون تكرار */
export function uniquePlaces(plan: TravelPlan): PlanPlace[] {
  const seen = new Map<string, PlanPlace>();
  for (const it of allItems(plan)) {
    if (it.place && !seen.has(it.place.name)) seen.set(it.place.name, it.place);
  }
  return [...seen.values()];
}

/** يعبّي الإحداثيات اللي رجعت من الخرائط في كل البنود */
export function withCoords(plan: TravelPlan, coords: Map<string, { lat: number; lng: number }>): TravelPlan {
  const fill = (it: PlanItem): PlanItem => {
    const c = it.place ? coords.get(it.place.name) : undefined;
    return c && it.place ? { ...it, place: { ...it.place, lat: c.lat, lng: c.lng } } : it;
  };
  return { ...plan, fixed: plan.fixed.map(fill), days: plan.days.map((d) => ({ ...d, items: d.items.map(fill) })) };
}

/** رابط خرائط للمكان (يفتح في جوجل ماب بدون أي مفتاح) */
export function mapsLink(place: PlanPlace, destination: string): string {
  const q = place.lat != null && place.lng != null ? `${place.lat},${place.lng}` : `${place.name} ${destination}`.trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

/** بحث حي عن الفندق بتواريخ الخطة وعدد المسافرين (رابط عادي بلا مفتاح)، أو null بلا تواريخ */
export function stayLink(it: PlanItem, destination: string, stay: { startDate: string; endDate: string; travelers: number }, currency: string): string | null {
  if (!isDate(stay.startDate) || !isDate(stay.endDate) || stay.endDate <= stay.startDate) return null;
  const u = new URL("https://www.booking.com/searchresults.html");
  u.searchParams.set("ss", `${it.place?.name ?? ""} ${destination}`.trim());
  u.searchParams.set("checkin", stay.startDate);
  u.searchParams.set("checkout", stay.endDate);
  u.searchParams.set("group_adults", String(Math.max(1, Math.round(stay.travelers))));
  u.searchParams.set("no_rooms", String(Math.max(1, Math.ceil(stay.travelers / 2))));
  u.searchParams.set("selected_currency", currency);
  return u.toString();
}

/** ملاحظة البند: المصدر وتاريخ قراءة السعر. رابط العرض المباشر طويل ومؤقت، فيبقى في الخطة فقط */
export function itemNote(it: PlanItem, plan: TravelPlan, dayLabel?: string): string {
  const parts = [TRAVEL_NOTE];
  if (dayLabel) parts.push(dayLabel);
  if (it.sourceName || it.sourceUrl) parts.push(`المصدر: ${it.sourceName ?? ""}${it.sourceUrl && it.priceKind !== "live" ? ` ${it.sourceUrl}` : ""}`.trim());
  parts.push(`السعر قُرئ ${plan.checkedOn}`);
  if (it.note) parts.push(it.note);
  return parts.join(" · ");
}

/** تحويل بنود مختارة من الخطة لبنود مخططة داخل الحدث */
export function planItemsToExpenses(event: BudgetEvent, plan: TravelPlan, ids: string[]): ExpenseItem[] {
  const want = new Set(ids);
  const out: ExpenseItem[] = [];
  const push = (it: PlanItem, dayLabel?: string) => {
    if (!want.has(it.id) || it.amount <= 0) return;
    out.push(
      createItem(event, {
        title: it.title,
        vendor: it.place?.name ?? null,
        categoryKey: it.categoryKey,
        plannedAmount: it.amount,
        currency: event.baseCurrency,
        exchangeRate: 1,
        status: "planned",
        dueDate: null,
        notes: itemNote(it, plan, dayLabel),
      }),
    );
  };
  plan.fixed.forEach((it) => push(it));
  plan.days.forEach((d) => d.items.forEach((it) => push(it, `اليوم ${d.day}`)));
  return out;
}

/** يربط كل بند من الخطة بالبند الذي نشأ عنه في الميزانية (بنفس ترتيب planItemsToExpenses) */
export function linkAdded(plan: TravelPlan, ids: string[], rows: ExpenseItem[]): Record<string, string> {
  const want = new Set(ids);
  const from = allItems(plan).filter((i) => want.has(i.id) && i.amount > 0);
  return Object.fromEntries(from.map((i, n) => [i.id, rows[n]?.id]).filter(([, id]) => id));
}

/** تاريخ اليوم بتوقيت الرياض */
export function riyadhToday(now = new Date()): string {
  return new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
}
