// قراءة الحجز من مستند (صورة أو PDF أو إيميل): تنظيف ما يرجعه القارئ الذكي وتحويله لخانات نموذج الحجز.
// لا تُترك خانة فارغة إذا كانت موجودة في المصدر: المسافرون والحالة وبقية التفاصيل تدخل الملاحظات.

import type { Booking, BookingKind } from "../types/budget.ts";

export interface RawBooking {
  kind?: string | null;
  title?: string | null;
  provider?: string | null;
  confirmation?: string | null;
  fromCity?: string | null;
  city?: string | null;
  startDate?: string | null;
  startTime?: string | null;
  endDate?: string | null;
  endTime?: string | null;
  travelers?: string[] | null;
  status?: string | null;
  price?: number | null;
  currency?: string | null;
  details?: string | null;
}

export interface BookingFill {
  patch: Partial<Booking>;
  amount: string;
  currency: string | null;
  /** أسماء الخانات اللي تعبّت (للتمييز في النموذج) */
  filled: string[];
}

const KINDS: BookingKind[] = ["flight", "hotel", "ticket", "car", "other"];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)/;
const AR_DIGITS = /[٠-٩۰-۹]/g;

const clean = (s: unknown, max: number): string | null => {
  if (typeof s !== "string") return null;
  const v = s.replace(AR_DIGITS, (d) => String((d.charCodeAt(0) & 0xf) % 10)).replace(/\s+/g, " ").trim();
  return v ? v.slice(0, max) : null;
};
const date = (s: unknown): string | null => {
  const v = clean(s, 10);
  if (!v || !ISO.test(v)) return null;
  const d = new Date(v + "T00:00:00Z");
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
};
const time = (s: unknown): string | null => {
  const m = clean(s, 8)?.match(TIME);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
};

export function normalizeBooking(raw: RawBooking, labels: { travelers: string; status: string } = { travelers: "المسافرون", status: "الحالة" }): BookingFill {
  const patch: Partial<Booking> = {};
  const filled: string[] = [];
  const set = <K extends keyof Booking>(k: K, v: Booking[K] | null) => {
    if (v == null || v === "") return;
    patch[k] = v as Booking[K];
    filled.push(k);
  };
  const kind = KINDS.includes(raw.kind as BookingKind) ? (raw.kind as BookingKind) : null;
  if (kind) set("kind", kind);
  set("title", clean(raw.title, 120));
  set("provider", clean(raw.provider, 80));
  set("confirmation", clean(raw.confirmation, 60)?.toUpperCase() ?? null);
  if (kind === "flight" || !kind) set("fromCity", clean(raw.fromCity, 80));
  set("city", clean(raw.city, 80));
  const start = date(raw.startDate);
  let end = date(raw.endDate);
  if (start && end && end < start) end = null;
  set("startDate", start);
  set("startTime", time(raw.startTime));
  set("endDate", end);
  set("endTime", time(raw.endTime));
  const people = (raw.travelers ?? []).map((t) => clean(t, 60)).filter(Boolean) as string[];
  const notes = [
    people.length ? `${labels.travelers}: ${[...new Set(people)].slice(0, 9).join("، ")}` : null,
    clean(raw.status, 40) ? `${labels.status}: ${clean(raw.status, 40)}` : null,
    clean(raw.details, 400),
  ].filter(Boolean).join(" · ");
  set("notes", notes ? notes.slice(0, 500) : null);
  const price = typeof raw.price === "number" && Number.isFinite(raw.price) && raw.price > 0 ? Math.round(raw.price * 1000) / 1000 : null;
  const currency = clean(raw.currency, 3)?.toUpperCase() ?? null;
  if (price) filled.push("amount");
  return { patch, amount: price ? String(price) : "", currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : null, filled };
}

/** يدمج ما تمت قراءته مع المسودة: القيم المقروءة تغلب، والمسودة تبقى للباقي */
export function applyBookingFill(draft: Booking, fill: BookingFill): Booking {
  const next = { ...draft, ...fill.patch };
  // نوع غير الطيران ما له مدينة مغادرة
  if (next.kind !== "flight") next.fromCity = null;
  if (!next.title && next.provider) next.title = next.provider;
  return next;
}
