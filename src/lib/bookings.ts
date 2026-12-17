// الحجوزات والمدن في الرحلة: ترتيب زمني، والمدينة لكل يوم، والإقامات حسب المدينة، وتحقق النموذج.

import type { Booking, BookingKind } from "../types/budget.ts";

export const BOOKING_KINDS: { id: BookingKind; label: string; icon: string }[] = [
  { id: "flight", label: "طيران", icon: "plane" },
  { id: "hotel", label: "فندق", icon: "bed" },
  { id: "ticket", label: "تذكرة", icon: "ticket" },
  { id: "car", label: "سيارة", icon: "compass" },
  { id: "other", label: "أخرى", icon: "note" },
];
export const MAX_BOOKINGS = 60;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** يرجّع رسالة الخطأ والحقل، أو null إذا الحجز سليم */
export function checkBooking(b: Booking): { error: string; field: "title" | "city" | "startDate" | "endDate" | "startTime" | "endTime" } | null {
  if (!b.title.trim()) return { error: "اكتب اسم الحجز، مثل رحلة الرياض أو فندق المطل", field: "title" };
  if (b.title.length > 120) return { error: "الاسم طويل، اختصره", field: "title" };
  if (!b.city.trim()) return { error: b.kind === "flight" ? "اكتب مدينة الوصول" : "اكتب المدينة", field: "city" };
  if (!ISO.test(b.startDate)) return { error: b.kind === "hotel" ? "اختر تاريخ الدخول" : "اختر التاريخ", field: "startDate" };
  if (b.startTime && !TIME.test(b.startTime)) return { error: "الوقت غير صحيح", field: "startTime" };
  if (b.endTime && !TIME.test(b.endTime)) return { error: "الوقت غير صحيح", field: "endTime" };
  if (b.kind === "hotel" && !b.endDate) return { error: "اختر تاريخ الخروج", field: "endDate" };
  if (b.endDate) {
    if (!ISO.test(b.endDate)) return { error: "التاريخ غير صحيح", field: "endDate" };
    if (b.endDate < b.startDate) return { error: b.kind === "hotel" ? "الخروج قبل الدخول" : "النهاية قبل البداية", field: "endDate" };
    if (b.kind === "hotel" && b.endDate === b.startDate) return { error: "الخروج لازم يكون بعد يوم الدخول على الأقل", field: "endDate" };
  }
  return null;
}

// في نفس اليوم بلا وقت لأحدهما: الوصول (طيران ثم سيارة) قبل الفندق قبل الفعاليات
const RANK: Record<string, number> = { flight: 0, car: 1, hotel: 2, ticket: 3, other: 4 };
/** ترتيب زمني: التاريخ ثم الوقت إن وُجد للاثنين، وإلا نوع الحجز، ثم الاسم */
export function sortBookings(list: Booking[]): Booking[] {
  return [...list].sort(
    (a, b) =>
      a.startDate.localeCompare(b.startDate) ||
      (a.startTime && b.startTime ? a.startTime.localeCompare(b.startTime) : RANK[a.kind] - RANK[b.kind]) ||
      a.title.localeCompare(b.title, "ar"),
  );
}

const day = (iso: string, add: number) => {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
};
export const nightsBetween = (from: string, to: string) => Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000);

/** إقامات الرحلة حسب المدينة بالترتيب، من حجوزات الفنادق (والليالي) */
export function cityStays(list: Booking[]): { city: string; from: string; to: string; nights: number }[] {
  const out: { city: string; from: string; to: string; nights: number }[] = [];
  for (const b of sortBookings(list)) {
    if (b.kind !== "hotel" || !b.endDate) continue;
    const city = b.city.trim();
    const last = out[out.length - 1];
    if (last && last.city === city && last.to >= b.startDate) {
      if (b.endDate > last.to) last.to = b.endDate;
      last.nights = nightsBetween(last.from, last.to);
    } else out.push({ city, from: b.startDate, to: b.endDate, nights: nightsBetween(b.startDate, b.endDate) });
  }
  return out;
}

/** مسار المدن بالترتيب (بدون تكرار متتالٍ)، من الطيران والفنادق وباقي الحجوزات */
export function cityRoute(list: Booking[]): string[] {
  const route: string[] = [];
  const push = (c?: string | null) => {
    const v = c?.trim();
    if (v && route[route.length - 1] !== v) route.push(v);
  };
  for (const b of sortBookings(list)) {
    if (b.kind === "flight") push(b.fromCity);
    push(b.city);
  }
  return route;
}

/** المدينة في يوم معيّن: الفندق اللي يغطي الليلة، وإلا آخر وصول طيران قبله أو فيه */
export function cityOn(list: Booking[], date: string): string | null {
  const sorted = sortBookings(list);
  const hotel = sorted.find((b) => b.kind === "hotel" && b.endDate && b.startDate <= date && date < b.endDate);
  if (hotel) return hotel.city.trim();
  let city: string | null = null;
  for (const b of sorted) {
    if (b.startDate > date) break;
    if (b.kind === "flight" || b.kind === "hotel") city = b.city.trim();
  }
  return city;
}

/** الحجوزات اللي تبدأ في يوم معيّن (وللفنادق: يوم الخروج أيضًا) */
export function bookingsOn(list: Booking[], date: string): { booking: Booking; edge: "start" | "end" }[] {
  const out: { booking: Booking; edge: "start" | "end" }[] = [];
  for (const b of sortBookings(list)) {
    if (b.startDate === date) out.push({ booking: b, edge: "start" });
    else if (b.kind === "hotel" && b.endDate === date) out.push({ booking: b, edge: "end" });
  }
  return out;
}

/** أيام الرحلة اللي ما فيها مكان إقامة (بين أول وآخر ليلة في الرحلة) */
export function nightsWithoutHotel(list: Booking[], start: string | null, end: string | null): string[] {
  if (!start || !end || end <= start) return [];
  const hotels = list.filter((b) => b.kind === "hotel" && b.endDate);
  if (!hotels.length) return [];
  const out: string[] = [];
  for (let d = start; d < end && out.length < 60; d = day(d, 1)) {
    if (!hotels.some((h) => h.startDate <= d && d < h.endDate!)) out.push(d);
  }
  return out;
}
