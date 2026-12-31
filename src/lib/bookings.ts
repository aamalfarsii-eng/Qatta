// الحجوزات والمدن في الرحلة: ترتيب زمني، والمدينة لكل يوم، والإقامات حسب المدينة، وتحقق النموذج.

import type { Booking, BookingKind, BookingLeg, ExpenseItem } from "../types/budget.ts";
import { isSuggested } from "./suggested.ts";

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

/**
 * سهم المسار. أسماء المدن غالبًا لاتينية، فبدون علامة اتجاه تنعرض «ميونخ ← مونتريال» من اليسار
 * لليمين والسهم يأشر عكس الرحلة. علامة RLM حول السهم وفي أول النص تخلي الترتيب من اليمين لليسار.
 */
const RLM = "\u200F";
export const ROUTE_SEP = " " + RLM + "←" + RLM + " ";
const rtl = (s: string) => (s ? RLM + s : s);
/** يشيل علامات الاتجاه للمقارنة */
export const stripMarks = (s: string) => s.replace(/[\u200E\u200F\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
/** «من ← إلى» بترتيب صحيح في الواجهة العربية */
export function routeText(cities: (string | null | undefined)[]): string {
  return rtl(cities.filter((x): x is string => !!x).join(ROUTE_SEP));
}

/** عنوان مسار واحد: من وين لوين ورقم الرحلة */
export function legLabel(l: BookingLeg): string {
  return rtl([[l.fromCity, l.city].filter(Boolean).join(ROUTE_SEP), l.flightNumber].filter(Boolean).join(" · ")).slice(0, 120);
}

/** نفس المطار حتى لو اختلفت الصالة: «Frankfurt (FRA)» و«Frankfurt (FRA) T1» */
const sameCity = (a: string, b: string) => {
  const k = (x: string) => stripMarks(x).replace(/\s+(T|Terminal\s*|صالة\s*)\d+\w?$/i, "").toLowerCase();
  return k(a) === k(b);
};

/** مسار التذكرة كاملًا: المدن بالترتيب، ومع انقطاع المسار (رجوع من مدينة ثانية) يفصل بـ « · » */
export function ticketRoute(legs: BookingLeg[]): string {
  const parts: string[][] = [];
  for (const l of legs) {
    const cur = parts[parts.length - 1];
    if (cur && l.fromCity && sameCity(cur[cur.length - 1], l.fromCity)) cur.push(l.city);
    else parts.push([l.fromCity, l.city].filter((x): x is string => !!x));
  }
  return rtl(parts.map((p) => p.join(ROUTE_SEP)).join(" · ")).slice(0, 120);
}

/**
 * اسم التذكرة: إذا الاسم المحفوظ هو اسم مسار واحد منها (تذاكر قديمة أو مستورَدة)، يصير المسار كاملًا.
 * الاسم اللي كتبه المستخدم بنفسه يبقى كما هو.
 */
export function bookingTitle(b: Booking): string {
  const legs = legsOf(b);
  if (!legs.length) return b.title;
  const t = stripMarks(b.title);
  const old = (x: string | null | undefined) => (x ? stripMarks(x).replace(/ ← /g, "←") : "");
  const tt = t.replace(/ ← /g, "←");
  if (t === stripMarks(ticketRoute(legs))) return ticketRoute(legs);
  const isLeg = !t || legs.some((l) => [legLabel(l), [l.fromCity, l.city].filter(Boolean).join(" ← "), l.city].some((x) => old(x) === tt));
  return isLeg ? ticketRoute(legs) || b.title : b.title;
}

const legsOf = (b: Booking): BookingLeg[] => (b.kind === "flight" && Array.isArray(b.legs) && b.legs.length > 1 ? b.legs : []);

/** للمواعيد واليومية: كل مسار في التذكرة يصير موعدًا بتاريخه ووقته (السعر يبقى على التذكرة) */
export function expandLegs(list: Booking[]): Booking[] {
  return list.flatMap((b) => {
    const legs = legsOf(b);
    if (!legs.length) return [b];
    return legs.map((l, i) => ({ ...b, id: b.id + "#" + i, title: legLabel(l) || b.title, fromCity: l.fromCity, city: l.city, startDate: l.startDate, startTime: l.startTime, endDate: l.endDate, endTime: l.endTime, legs: null }));
  });
}

/**
 * تذاكر قديمة انحفظت حجزًا لكل مسار (نفس رقم الحجز): تُجمع في حجز واحد بمساراته.
 * أول مسار يبقى هو الحجز (بمعرّفه وبنده ومستنده)، والباقي يدخل مساراته.
 */
export function mergeLegBookings(list: Booking[]): Booking[] {
  const groups = new Map<string, Booking[]>();
  for (const b of list) {
    const key = b.kind === "flight" && !legsOf(b).length && b.confirmation?.trim() ? b.confirmation.trim().toUpperCase() + "|" + (b.provider ?? "").trim().toLowerCase() : "";
    if (key) groups.set(key, [...(groups.get(key) ?? []), b]);
  }
  const merged = new Map<string, Booking>();
  const drop = new Set<string>();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const sorted = sortBookings(g);
    const legs: BookingLeg[] = sorted.map((b) => ({ fromCity: b.fromCity ?? null, city: b.city, startDate: b.startDate, startTime: b.startTime ?? null, endDate: b.endDate ?? null, endTime: b.endTime ?? null, flightNumber: null }));
    const first = sorted[0], last = legs[legs.length - 1];
    merged.set(first.id, {
      ...first,
      title: ticketRoute(legs) || first.title,
      city: last.city,
      endDate: last.endDate ?? last.startDate,
      endTime: last.endTime,
      itemId: first.itemId ?? sorted.find((b) => b.itemId)?.itemId ?? null,
      attachment: first.attachment ?? sorted.find((b) => b.attachment)?.attachment ?? null,
      legs,
    });
    for (const b of sorted.slice(1)) drop.add(b.id);
  }
  if (!merged.size) return list;
  return list.filter((b) => !drop.has(b.id)).map((b) => merged.get(b.id) ?? b);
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
  for (const b of sortBookings(expandLegs(list))) {
    if (b.kind === "flight") push(b.fromCity);
    push(b.city);
  }
  return route;
}

/** المدينة في يوم معيّن: الفندق اللي يغطي الليلة، وإلا آخر وصول طيران قبله أو فيه */
export function cityOn(list: Booking[], date: string): string | null {
  const sorted = sortBookings(expandLegs(list));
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
  for (const b of sortBookings(expandLegs(list))) {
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

/** حالة الدفع في وثيقة الحجز: مدفوع أو تذكرة صادرة */
export const looksPaid = (status: unknown): boolean => typeof status === "string" && /\b(paid|ticketed|issued)\b|مدفوع|تم الدفع|صادرة|مصدرة/i.test(status) && !/unpaid|غير مدفوع|بانتظار الدفع|pending/i.test(status);

/**
 * خيار «مدفوع» في الحجز ينعكس على بنده في الميزانية:
 * مدفوع = الفعلي هو المخطط (إن لم يُسجّل) والدافع المختار؛ غير مدفوع = يرجع محجوزًا بلا مبلغ فعلي.
 * يرجّع البند نفسه إذا ما فيه تغيير.
 */
export function setItemPaid(item: ExpenseItem, paid: boolean, payerId: string | null, now: string): ExpenseItem {
  if (paid) {
    if (item.status === "paid" && item.actualAmount != null) return item;
    return { ...item, status: "paid", actualAmount: item.actualAmount ?? item.plannedAmount, paidByParticipantId: item.paidByParticipantId ?? (item.payers?.length ? null : payerId), updatedAt: now };
  }
  if (item.status !== "paid" && item.actualAmount == null) return item;
  return { ...item, status: "booked", actualAmount: null, paidByParticipantId: null, payers: null, updatedAt: now };
}

/** مسار فاضي يكمل من آخر مسار: من مدينة وصوله وبتاريخه */
export function nextLeg(prev?: BookingLeg | null): BookingLeg {
  return { fromCity: prev?.city ?? null, city: "", startDate: prev?.endDate ?? prev?.startDate ?? "", startTime: null, endDate: null, endTime: null, flightNumber: null };
}

/** يرتّب المسارات بالتاريخ والوقت وينظّف الخانات */
export function cleanLegs(legs: BookingLeg[]): BookingLeg[] {
  return legs
    .map((l) => ({ fromCity: l.fromCity?.trim() || null, city: l.city.trim(), startDate: l.startDate, startTime: l.startTime || null, endDate: l.endDate || null, endTime: l.endTime || null, flightNumber: l.flightNumber?.trim().toUpperCase() || null }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || (a.startTime && b.startTime ? a.startTime.localeCompare(b.startTime) : 0));
}

/** يرجّع رقم المسار (من 0) ورسالة الخطأ، أو null إذا كل المسارات سليمة */
export function checkLegs(legs: BookingLeg[]): { index: number; error: string } | null {
  for (let i = 0; i < legs.length; i++) {
    const l = legs[i];
    if (!l.city.trim()) return { index: i, error: "اكتب مدينة الوصول" };
    if (!ISO.test(l.startDate)) return { index: i, error: "اختر تاريخ الإقلاع" };
    if ((l.startTime && !TIME.test(l.startTime)) || (l.endTime && !TIME.test(l.endTime))) return { index: i, error: "الوقت غير صحيح" };
    if (l.endDate && (!ISO.test(l.endDate) || l.endDate < l.startDate)) return { index: i, error: "الوصول قبل الإقلاع" };
  }
  return null;
}

/** بداية التذكرة ونهايتها ومدنها من مساراتها (بعد cleanLegs) */
export function legsSpan(legs: BookingLeg[]): Pick<Booking, "fromCity" | "city" | "startDate" | "startTime" | "endDate" | "endTime"> {
  const first = legs[0], last = legs[legs.length - 1];
  return { fromCity: first.fromCity, city: last.city, startDate: first.startDate, startTime: first.startTime, endDate: last.endDate ?? last.startDate, endTime: last.endTime };
}

/** المبلغ الحالي للبند: الفعلي إذا مدفوع، وإلا المخطط */
export const itemPrice = (item: ExpenseItem): number => (item.status === "paid" && item.actualAmount != null ? item.actualAmount : item.plannedAmount);

/**
 * سعر الحجز تغيّر (تعديل الحجز أو رسوم تغيير): البند المدفوع يتحدث مبلغه الفعلي، والمخطط يتحدث مخططه.
 * يرجّع البند نفسه إذا ما تغيّر شي.
 */
export function repriceItem(item: ExpenseItem, price: number, now: string): ExpenseItem {
  const round = Math.round(price * 100) / 100;
  if (round === itemPrice(item)) return item;
  return item.status === "paid" && item.actualAmount != null ? { ...item, actualAmount: round, updatedAt: now } : { ...item, plannedAmount: round, updatedAt: now };
}

/** نوع الحجز المناسب لبند، أو null لما لا يُحجز عادة (أكل ومشتريات) */
export function kindForItem(i: Pick<ExpenseItem, "categoryKey" | "title">): BookingKind | null {
  if (i.categoryKey === "lodging") return "hotel";
  if (i.categoryKey === "activities") return "ticket";
  if (i.categoryKey !== "transport") return null;
  if (/طيران|flight|airfare/i.test(i.title)) return "flight";
  return /سيارة|\bcar\b/i.test(i.title) ? "car" : "other";
}

/** بند ما زال خطة فقط، ولم يرتبط بحجز */
export const awaitsBooking = (i: ExpenseItem, bookings: Booking[]): boolean =>
  i.status === "planned" && i.actualAmount == null && !i.contractId && !bookings.some((b) => b.itemId === i.id);

/** بند خطة السفر الذي يخصه تأكيد جديد. للفندق والطيران فقط، وإذا كان واحدًا لا يحتمل غيره */
export function planItemFor(kind: BookingKind, items: ExpenseItem[], bookings: Booking[]): ExpenseItem | null {
  if (kind !== "hotel" && kind !== "flight") return null;
  const hits = items.filter((i) => isSuggested(i) && awaitsBooking(i, bookings) && kindForItem(i) === kind);
  return hits.length === 1 ? hits[0] : null;
}

/**
 * تأكيد الحجز يحوّل بند الخطة نفسه إلى حجز بسعره الحقيقي، بلا بند ثانٍ.
 * المدفوع: يبقى تقدير الخطة في المخطط والسعر الحقيقي في الفعلي. غير المدفوع: محجوز بالسعر الحقيقي.
 * rate: سعر عملة الحجز بعملة الرحلة.
 */
export function confirmItem(
  item: ExpenseItem,
  c: { price: number; currency: string; rate: number; title: string; vendor: string | null; dueDate: string; paid: boolean; payerId: string | null },
  now: string,
): ExpenseItem {
  const plan = item.currency === c.currency ? item.plannedAmount : Math.round(((item.plannedAmount * (item.exchangeRate || 1)) / c.rate) * 100) / 100;
  return {
    ...item,
    title: isSuggested(item) ? stripMarks(c.title).slice(0, 120) : item.title,
    vendor: c.vendor ?? item.vendor,
    currency: c.currency,
    exchangeRate: c.rate,
    dueDate: item.dueDate ?? c.dueDate,
    status: c.paid ? "paid" : "booked",
    plannedAmount: c.paid ? plan : c.price,
    actualAmount: c.paid ? c.price : null,
    paidByParticipantId: c.paid ? c.payerId : null,
    updatedAt: now,
  };
}
