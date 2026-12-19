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
  /** للطيران: كل مسار في التذكرة بالترتيب (ذهاب، ترانزيت، عودة) */
  legs?: RawLeg[] | null;
}

export interface RawLeg {
  fromCity?: string | null;
  toCity?: string | null;
  departDate?: string | null;
  departTime?: string | null;
  arriveDate?: string | null;
  arriveTime?: string | null;
  flightNumber?: string | null;
}

/** مسار واحد جاهز للحفظ كحجز طيران مستقل */
export interface BookingLeg {
  fromCity: string | null;
  city: string;
  startDate: string;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  flightNumber: string | null;
}

export interface BookingFill {
  patch: Partial<Booking>;
  amount: string;
  currency: string | null;
  /** أسماء الخانات اللي تعبّت (للتمييز في النموذج) */
  filled: string[];
  /** مسارات التذكرة لما تكون أكثر من مسار، الأول منها هو المعبّى في النموذج */
  legs: BookingLeg[];
  /** عملة مكتوبة في المستند لكنها مو بين عملات التطبيق، فما نعبّي المبلغ بعملة غلط */
  unsupportedCurrency: string | null;
}

// رموز وأسماء العملات الشائعة اللي قد ترجع بدل الرمز الدولي
const CURRENCY_WORDS: Record<string, string> = {
  "$": "USD", "US$": "USD", "دولار": "USD", "€": "EUR", "يورو": "EUR", "£": "GBP", "جنيه استرليني": "GBP", "¥": "JPY", "ين": "JPY",
  "ر.س": "SAR", "﷼": "SAR", "ريال": "SAR", "ريال سعودي": "SAR", "SR": "SAR", "د.إ": "AED", "درهم": "AED", "درهم إماراتي": "AED",
  "د.ك": "KWD", "دينار كويتي": "KWD", "ر.ق": "QAR", "ريال قطري": "QAR", "د.ب": "BHD", "دينار بحريني": "BHD", "ر.ع": "OMR", "ريال عماني": "OMR",
  "ج.م": "EGP", "جنيه مصري": "EGP", "₺": "TRY", "ليرة تركية": "TRY", "TL": "TRY", "فرنك سويسري": "CHF",
};
const currencyCode = (s: unknown): string | null => {
  const v = typeof s === "string" ? s.trim() : "";
  if (!v) return null;
  const mapped = CURRENCY_WORDS[v] ?? CURRENCY_WORDS[v.toUpperCase()];
  if (mapped) return mapped;
  const up = v.toUpperCase();
  return /^[A-Z]{3}$/.test(up) ? up : null;
};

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

export function normalizeLegs(raw: RawLeg[] | null | undefined): BookingLeg[] {
  const out: BookingLeg[] = [];
  for (const l of (raw ?? []).slice(0, 12)) {
    const startDate = date(l?.departDate);
    const city = clean(l?.toCity, 80);
    if (!startDate || !city) continue;
    let endDate = date(l?.arriveDate);
    if (endDate && endDate < startDate) endDate = null;
    out.push({ fromCity: clean(l?.fromCity, 80), city, startDate, startTime: time(l?.departTime), endDate, endTime: time(l?.arriveTime), flightNumber: clean(l?.flightNumber, 12)?.toUpperCase() ?? null });
  }
  return out;
}

export function normalizeBooking(raw: RawBooking, labels: { travelers: string; status: string } = { travelers: "المسافرون", status: "الحالة" }, supported?: readonly string[]): BookingFill {
  const patch: Partial<Booking> = {};
  const filled: string[] = [];
  const set = <K extends keyof Booking>(k: K, v: Booking[K] | null) => {
    if (v == null || v === "") return;
    patch[k] = v as Booking[K];
    filled.push(k);
  };
  let kind = KINDS.includes(raw.kind as BookingKind) ? (raw.kind as BookingKind) : null;
  const legs = kind === "flight" || !kind ? normalizeLegs(raw.legs) : [];
  if (legs.length && !kind) kind = "flight";
  if (legs.length) {
    // أول مسار هو اللي يتعبى في النموذج، والباقي يُحفظ معه كحجوزات منفصلة
    const [first] = legs;
    raw = { ...raw, fromCity: first.fromCity ?? raw.fromCity, city: first.city, startDate: first.startDate, startTime: first.startTime, endDate: first.endDate, endTime: first.endTime };
  }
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
  const currency = currencyCode(raw.currency);
  // عملة خارج قائمة التطبيق: لا نعبّي المبلغ عشان ما يُحسب بعملة الحدث غلط
  const unsupportedCurrency = price && currency && supported && !supported.includes(currency) ? currency : null;
  const amount = price && !unsupportedCurrency ? String(price) : "";
  if (amount) filled.push("amount");
  if (amount && currency) filled.push("currency");
  return { patch, amount, currency: unsupportedCurrency ? null : currency, filled, legs: legs.length > 1 ? legs : [], unsupportedCurrency };
}

/** يدمج ما تمت قراءته مع المسودة: القيم المقروءة تغلب، والمسودة تبقى للباقي */
export function applyBookingFill(draft: Booking, fill: BookingFill): Booking {
  const next = { ...draft, ...fill.patch };
  // نوع غير الطيران ما له مدينة مغادرة
  if (next.kind !== "flight") next.fromCity = null;
  if (!next.title && next.provider) next.title = next.provider;
  return next;
}

/** عنوان قصير لمسار: من وين لوين ورقم الرحلة */
export function legTitle(l: BookingLeg): string {
  return [[l.fromCity, l.city].filter(Boolean).join(" ← "), l.flightNumber].filter(Boolean).join(" · ").slice(0, 120);
}

/**
 * التذكرة متعددة المسارات تُحفظ حجزًا لكل مسار، كلها بنفس رقم الحجز والجهة والملاحظات والبند المرتبط.
 * المسار الأول هو النموذج نفسه بعد مراجعة المستخدم، وهذي ترجع بقية المسارات.
 */
export function extraLegBookings(first: Booking, legs: BookingLeg[], newId: () => string): Booking[] {
  return legs.slice(1).map((l) => ({
    ...first,
    id: newId(),
    kind: "flight" as const,
    title: legTitle(l) || first.title,
    fromCity: l.fromCity,
    city: l.city,
    startDate: l.startDate,
    startTime: l.startTime,
    endDate: l.endDate,
    endTime: l.endTime,
    attachment: first.attachment ?? null,
  }));
}
