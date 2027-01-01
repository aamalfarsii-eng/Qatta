// ما يقوله مشهد القسم: كم نورًا يبقى مضاء، وأي مرحلة من المبنى تظهر. الرسم في components/visual/Vista

import type { EventBundle, EventType } from "../types/budget.ts";
import { computeTransfers } from "./accounting.ts";

/** أدوار مبنى المشروع المكتملة من ستة. السادس لا يكتمل إلا مع ١٠٠٪ */
export const STOREYS = 6;
export const storeys = (progress: number) => Math.floor((Math.max(0, Math.min(100, progress)) * STOREYS) / 100 + 1e-6);

/** بيت المصاريف المشتركة مرسوم بأربعة أحجام، نختار أصغر واحد يكفي أهله */
export const rooms = (people: number) => [4, 6, 9].find((n) => people <= n) ?? 12;

/** مشهد كل نوع: المصروف المشترك بيت بغرف، والمشروع القائم محل مفتوح، والباقي باسم نوعه */
export type VistaKind = "trip" | "party" | "birthday" | "occasion" | "month" | "flat" | "shop" | "build";
export const vistaOf = (type: EventType, running = false): VistaKind => (type === "project" ? (running ? "shop" : "build") : type === "monthly" ? "flat" : type);

/** أنوار المحل: الرابح نصفها على الأقل ويزيد مع هامشه، والخسران ينطفئ. وقبل أي حركة يبقى منوّرًا */
export const shopLights = (income: number, expenses: number) =>
  expenses > income + 0.004 ? 0 : income > 0 ? 0.5 + 0.5 * (1 - expenses / income) : 1;

/** كم نورً يبقى مضاء: ما دام فيه باقٍ يبقى واحد على الأقل */
export const lampsLeft = (left: number, total: number) => (left <= 0 ? 0 : Math.max(1, Math.round(Math.min(1, left) * total)));

/** أهل البيت المشترك: من عليه تحويل ينطفئ شباكه */
export function residents(bundle: EventBundle): { name: string; clear: boolean }[] {
  if (bundle.event.type !== "monthly") return [];
  const owes = new Set(computeTransfers(bundle).map((t) => t.fromParticipantId));
  return bundle.participants.filter((p) => !p.removedAt).map((p) => ({ name: p.displayName, clear: !owes.has(p.id) }));
}

/** طبيعة وجهة السفر في مشهده: بحر (الافتراضي)، جبال، صحراء، أو مدينة */
export type TripLand = "sea" | "mountain" | "desert" | "city";
/** الطبائع التي لها رسم جاهز في public/scenes/{day,night}/trip-<land>.webp، وما سواها يرجع لمشهد البحر */
export const TRIP_ART: ReadonlySet<TripLand> = new Set<TripLand>(["sea", "mountain", "desert"]);
const LANDS: [TripLand, string[]][] = [
  ["mountain", ["أبها", "ابها", "السودة", "الطائف", "الباحة", "النماص", "تنومة", "فيفا", "الهدا", "الشفا", "بلجرشي", "رجال ألمع", "جورجيا", "تبليسي", "سويسرا", "زيورخ", "انترلاكن", "إنترلاكن", "البوسنة", "طرابزون", "أوزنجول", "ازربيجان", "أذربيجان", "قبالة", "abha", "taif", "baha", "alps", "switzerland", "interlaken", "georgia", "tbilisi", "trabzon"]],
  ["desert", ["العلا", "العُلا", "حائل", "الربع الخالي", "نيوم", "تبوك", "مدائن صالح", "الحجر", "البتراء", "وادي رم", "الجوف", "alula", "al ula", "hail", "petra", "wadi rum"]],
  ["city", ["دبي", "الرياض", "القاهرة", "لندن", "باريس", "اسطنبول", "إسطنبول", "نيويورك", "طوكيو", "سيول", "كوالالمبور", "سنغافورة", "الدوحة", "dubai", "riyadh", "cairo", "london", "paris", "istanbul", "new york", "tokyo", "seoul", "kuala lumpur", "singapore", "doha"]],
  ["sea", ["جدة", "ينبع", "أملج", "املج", "الخبر", "الدمام", "المالديف", "بالي", "جزر", "شاطئ", "بحر", "jeddah", "maldives", "bali", "beach", "island"]],
];
/** أول طبيعة تطابق مدينة حجز أو اسم الحدث. النصوص بالترتيب: مدن الفنادق ثم بقية الحجوزات ثم الاسم */
export function tripLand(texts: (string | null | undefined)[]): TripLand {
  for (const raw of texts) {
    const t = (raw ?? "").toLowerCase();
    if (!t) continue;
    for (const [land, words] of LANDS) if (words.some((w) => t.includes(w))) return land;
  }
  return "sea";
}
/** نصوص حدث الرحلة التي تدل على وجهته */
export function tripTexts(bundle: EventBundle): string[] {
  const books = bundle.event.bookings ?? [];
  return [...books.filter((b) => b.kind === "hotel").map((b) => b.city), ...books.filter((b) => b.kind !== "hotel").map((b) => b.city), bundle.event.name];
}
