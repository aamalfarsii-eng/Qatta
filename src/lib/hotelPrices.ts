// أسعار الفنادق المباشرة من Google Hotels عبر SerpApi (في الخادم فقط، المفتاح SERPAPI_KEY).
// يُرسل اسم الوجهة والتواريخ والعملة فقط، بلا أي بيانات عن المستخدم.
// البحث الواحد يُحسب من الباقة الشهرية. أي تعذّر يرجع null فيكمل المساعد بأسعار الويب التقريبية.
import { round2 } from "./accounting.ts";
import { allItems, isDate, safeUrl, type PlanItem, type TravelPlan } from "./travelPlan.ts";

export interface HotelStay {
  checkIn: string;
  checkOut: string;
  travelers: number;
  currency: string;
}

export interface HotelOption {
  id: string;
  name: string;
  stars: number | null;
  rating: number | null;
  reviews: number | null;
  /** سعر غرفة واحدة لكل الليالي مع الضريبة */
  roomTotal: number;
  /** سعر المجموعة كاملة: كل الغرف وكل الليالي */
  groupTotal: number;
  token: string;
  stay: HotelStay;
}

export interface HotelOffer {
  source: string;
  link: string;
  roomTotal: number;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const pos = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** شخصان في الغرفة. السعر يُطلب لغرفة واحدة ثم يُضرب في عدد الغرف */
export const roomsFor = (travelers: number): number => Math.max(1, Math.ceil(travelers / 2));
const guestsPerRoom = (travelers: number): number => (travelers > 1 ? 2 : 1);

export const nightsOf = (s: Pick<HotelStay, "checkIn" | "checkOut">): number =>
  Math.round((Date.parse(s.checkOut) - Date.parse(s.checkIn)) / 86_400_000);

/** التواريخ صالحة للبحث: من اليوم فصاعدًا، وليلة إلى 30 ليلة */
export function validStay(checkIn: unknown, checkOut: unknown, today: string): boolean {
  if (!isDate(checkIn) || !isDate(checkOut) || checkIn < today) return false;
  const n = nightsOf({ checkIn, checkOut });
  return n >= 1 && n <= 30;
}

/** المجموع مع الضريبة والرسوم إن وُجد، وإلا أقل مجموع معروض */
function stayTotal(v: unknown): number | null {
  const r = obj(obj(v).total_rate);
  return pos(r.extracted_after_taxes_fees) ?? pos(r.extracted_lowest);
}

export function readHotels(json: unknown, stay: HotelStay, prefix: string, max = 12): HotelOption[] {
  const out: HotelOption[] = [];
  for (const p of list(obj(json).properties)) {
    const roomTotal = stayTotal(p);
    const name = text(p.name), token = text(p.property_token);
    if (!roomTotal || !name || !token) continue;
    out.push({
      id: `${prefix}${out.length + 1}`,
      name: name.slice(0, 120),
      stars: pos(p.extracted_hotel_class),
      rating: pos(p.overall_rating),
      reviews: pos(p.reviews),
      roomTotal: round2(roomTotal),
      groupTotal: round2(roomTotal * roomsFor(stay.travelers)),
      token,
      stay,
    });
    if (out.length >= max) break;
  }
  return out;
}

/** أرخص عرض يتسع للنزلاء وله رابط حجز: السعر والرابط من نفس العرض دائمًا */
export function readOffer(json: unknown, travelers: number): HotelOffer | null {
  const j = obj(json);
  let best: HotelOffer | null = null;
  for (const o of [...list(j.featured_prices), ...list(j.prices)]) {
    const link = safeUrl(o.link), roomTotal = stayTotal(o), guests = pos(o.num_guests);
    if (!link || !roomTotal || (guests && guests < guestsPerRoom(travelers))) continue;
    if (!best || roomTotal < best.roomTotal) best = { source: text(o.source).slice(0, 80) || new URL(link).hostname, link, roomTotal: round2(roomTotal) };
  }
  return best;
}

async function call(params: Record<string, string>, stay: HotelStay, key: string): Promise<unknown> {
  const u = new URL("https://serpapi.com/search.json");
  const all = {
    engine: "google_hotels",
    hl: "en",
    gl: "sa",
    check_in_date: stay.checkIn,
    check_out_date: stay.checkOut,
    adults: String(guestsPerRoom(stay.travelers)),
    currency: stay.currency,
    ...params,
    api_key: key,
  };
  for (const [k, v] of Object.entries(all)) u.searchParams.set(k, v);
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(25_000), cache: "no-store" });
    // الرابط فيه المفتاح، فلا يُكتب في السجل
    if (!r.ok) return console.error("hotel-prices", r.status), null;
    return await r.json();
  } catch (e) {
    console.error("hotel-prices", (e as Error).name);
    return null;
  }
}

/** null إذا تعذّرت الخدمة أو خلصت الباقة، وقائمة فاضية إذا لا نتائج */
export async function searchHotels(query: string, cheapest: boolean, stay: HotelStay, key: string, prefix: string): Promise<HotelOption[] | null> {
  const json = await call({ q: query, ...(cheapest ? { sort_by: "3" } : {}) }, stay, key);
  return json == null ? null : readHotels(json, stay, prefix);
}

export async function hotelOffer(h: HotelOption, key: string): Promise<HotelOffer | null> {
  const json = await call({ q: h.name, property_token: h.token }, h.stay, key);
  return json == null ? null : readOffer(json, h.stay.travelers);
}

/** يثبت سعر الفندق المختار من المصدر نفسه، لا من كتابة النموذج */
export function applyHotel(it: PlanItem, h: HotelOption, offer: HotelOffer | null, en = false): PlanItem {
  const rooms = roomsFor(h.stay.travelers), nights = nightsOf(h.stay), room = offer?.roomTotal ?? h.roomTotal;
  const q = new URL("https://www.google.com/travel/search");
  q.searchParams.set("q", h.name);
  const n = room.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return {
    ...it,
    amount: round2(room * rooms),
    place: { name: h.name, lat: null, lng: null },
    sourceName: offer?.source ?? "Google Hotels",
    sourceUrl: offer?.link ?? q.toString(),
    priceKind: offer ? "live" : "dated",
    note: en
      ? `${h.stay.checkIn} to ${h.stay.checkOut} · nights: ${nights} · room total ${n} ${h.stay.currency} × rooms: ${rooms}`
      : `${h.stay.checkIn} إلى ${h.stay.checkOut} · الليالي: ${nights} · سعر الغرفة للمدة ${n} ${h.stay.currency} × الغرف: ${rooms}`,
  };
}

/** بنود الخطة التي اختار لها المساعد فندقًا من البحث المباشر. الفندق الواحد مرة واحدة */
export function chosenHotels(raw: unknown, plan: TravelPlan, found: Map<string, HotelOption>): Map<string, HotelOption> {
  const r = obj(raw);
  const ids = new Map<string, string>();
  list(r.fixed).forEach((x, i) => ids.set(`f${i}`, text(x.hotelId)));
  list(r.days).forEach((d, di) => list(d.items).forEach((x, i) => ids.set(`d${di}-${i}`, text(x.hotelId))));
  const used = new Set<string>(), out = new Map<string, HotelOption>();
  for (const it of allItems(plan)) {
    const h = found.get(ids.get(it.id) ?? "");
    if (!h || it.categoryKey !== "lodging" || used.has(h.id)) continue;
    used.add(h.id);
    out.set(it.id, h);
  }
  return out;
}
