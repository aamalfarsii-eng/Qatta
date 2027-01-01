// ما يقوله مشهد القسم: كم نورًا يبقى مضاء، وأي مرحلة من المبنى تظهر. الرسم في components/visual/Vista

import type { EventBundle, EventType } from "../types/budget.ts";
import { computeTransfers } from "./accounting.ts";

/** أدوار مبنى المشروع المكتملة من ستة. السادس لا يكتمل إلا مع ١٠٠٪ */
export const STOREYS = 6;
export const storeys = (progress: number) => Math.floor((Math.max(0, Math.min(100, progress)) * STOREYS) / 100 + 1e-6);

/** بيت المصاريف المشتركة مرسوم بأربعة أحجام، نختار أصغر واحد يكفي أهله */
export const rooms = (people: number) => [4, 6, 9].find((n) => people <= n) ?? 12;

/** مشهد كل نوع: المصروف المشترك بيت بغرف، والمشروع القائم محل مفتوح، والباقي باسم نوعه */
/** island: مشهد «نظرة عامة»، جزيرة طايرة خيالية ما لها علاقة بأي قسم */
export type VistaKind = "trip" | "party" | "birthday" | "occasion" | "month" | "flat" | "shop" | "build" | "island";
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

/** مشهد وجهة السفر. sea هو مشهد البحر المتحرك الأصلي، وكل ما سواه صورة في public/scenes/{day,night}/trip-<مشهد>.webp */
export type TripLand =
  | "sea" | "mountain" | "desert" | "umrah" | "islands" | "city"
  | "riyadh" | "dubai" | "istanbul" | "cairo" | "london" | "paris" | "kl"
  | "italy" | "greece" | "japan" | "china";
/** المشاهد التي لها صورة جاهزة. sea ليس منها لأنه فيديو */
export const TRIP_ART: ReadonlySet<TripLand> = new Set<TripLand>([
  "mountain", "desert", "umrah", "islands", "city", "riyadh", "dubai", "istanbul", "cairo", "london", "paris", "kl", "italy", "greece", "japan", "china",
]);

/** المدن التي لها مشهدها الخاص. تُفحص أولًا */
const CITY_SCENES: [TripLand, string[]][] = [
  ["umrah", ["مكة", "مكة المكرمة", "مكه", "المدينة المنورة", "المدينه المنوره", "العمرة", "عمرة", "makkah", "mecca", "madinah", "medina", "umrah"]],
  ["mountain", ["أبها", "السودة", "الطائف", "الباحة", "النماص", "تنومة", "فيفا", "الهدا", "الشفا", "بلجرشي", "رجال ألمع", "خميس مشيط", "طرابزون", "أوزنجول", "اوزنجول", "abha", "taif", "baha", "trabzon", "uzungol"]],
  ["desert", ["العلا", "العُلا", "حائل", "الربع الخالي", "مدائن صالح", "الحجر", "البتراء", "وادي رم", "alula", "al ula", "hail", "petra", "wadi rum"]],
  ["sea", ["جدة", "ينبع", "أملج", "الخبر", "الدمام", "شرم الشيخ", "الغردقة", "jeddah", "yanbu", "umluj", "khobar", "dammam", "sharm el sheikh", "hurghada"]],
  ["islands", ["المالديف", "بالي", "سيشل", "موريشيوس", "بوكيت", "لنكاوي", "maldives", "bali", "seychelles", "mauritius", "phuket", "langkawi"]],
  ["riyadh", ["الرياض", "riyadh"]],
  ["dubai", ["دبي", "dubai"]],
  ["istanbul", ["اسطنبول", "إسطنبول", "istanbul"]],
  ["cairo", ["القاهرة", "الجيزة", "cairo", "giza"]],
  ["london", ["لندن", "london"]],
  ["paris", ["باريس", "paris"]],
  ["kl", ["كوالالمبور", "كوالا لمبور", "kuala lumpur"]],
  ["italy", ["روما", "rome", "roma"]],
  ["greece", ["أثينا", "سانتوريني", "athens", "santorini"]],
  ["japan", ["طوكيو", "tokyo"]],
  ["china", ["بكين", "beijing"]],
];

/** الدول ومدنها: أي مدينة في الدولة ما لها مشهد خاص تاخذ مشهد دولتها */
const COUNTRY_SCENES: { scene: TripLand; country: string; words: string[] }[] = [
  { scene: "riyadh", country: "Saudi Arabia", words: ["السعودية", "بريدة", "عنيزة", "القصيم", "الخرج", "الجبيل", "الأحساء", "الهفوف", "جازان", "جيزان", "نجران", "تبوك", "نيوم", "الجوف", "سكاكا", "عرعر", "القطيف", "saudi", "ksa", "qassim", "buraidah", "jubail", "ahsa", "jazan", "najran", "tabuk", "neom"] },
  { scene: "dubai", country: "UAE", words: ["الإمارات", "الامارات", "أبوظبي", "أبو ظبي", "الشارقة", "العين", "رأس الخيمة", "الفجيرة", "عجمان", "uae", "emirates", "abu dhabi", "sharjah", "al ain", "ras al khaimah", "fujairah", "ajman"] },
  { scene: "istanbul", country: "Turkey", words: ["تركيا", "أنطاليا", "انطاليا", "بورصة", "أنقرة", "انقرة", "إزمير", "ازمير", "بودروم", "سبانجا", "كابادوكيا", "turkey", "türkiye", "turkiye", "antalya", "bursa", "ankara", "izmir", "bodrum", "sapanca", "cappadocia"] },
  { scene: "cairo", country: "Egypt", words: ["مصر", "الإسكندرية", "الاسكندرية", "الأقصر", "الاقصر", "أسوان", "اسوان", "egypt", "alexandria", "luxor", "aswan"] },
  { scene: "london", country: "United Kingdom", words: ["بريطانيا", "المملكة المتحدة", "إنجلترا", "انجلترا", "اسكتلندا", "مانشستر", "إدنبرة", "ادنبرة", "برمنغهام", "ليفربول", "uk", "united kingdom", "england", "britain", "scotland", "manchester", "edinburgh", "birmingham", "liverpool"] },
  { scene: "paris", country: "France", words: ["فرنسا", "ليون", "مارسيليا", "france", "cannes", "lyon", "marseille"] },
  { scene: "kl", country: "Malaysia", words: ["ماليزيا", "بينانج", "جنتنج", "malaysia", "penang", "genting"] },
  { scene: "islands", country: "Maldives / Indonesia", words: ["إندونيسيا", "اندونيسيا", "indonesia"] },
  { scene: "italy", country: "Italy", words: ["إيطاليا", "ايطاليا", "ميلان", "ميلانو", "البندقية", "فينيسيا", "فلورنسا", "نابولي", "italy", "milan", "milano", "venice", "florence", "naples"] },
  { scene: "greece", country: "Greece", words: ["اليونان", "ميكونوس", "كريت", "greece", "mykonos", "crete"] },
  { scene: "japan", country: "Japan", words: ["اليابان", "كيوتو", "أوساكا", "اوساكا", "japan", "kyoto", "osaka"] },
  { scene: "china", country: "China", words: ["الصين", "شنغهاي", "قوانغتشو", "شنزن", "china", "shanghai", "guangzhou", "shenzhen"] },
  { scene: "mountain", country: "Georgia", words: ["جورجيا", "تبليسي", "باتومي", "georgia", "tbilisi", "batumi"] },
  { scene: "mountain", country: "Switzerland", words: ["سويسرا", "زيورخ", "جنيف", "انترلاكن", "إنترلاكن", "لوسيرن", "switzerland", "zurich", "geneva", "interlaken", "lucerne", "alps"] },
  { scene: "mountain", country: "Bosnia", words: ["البوسنة", "سراييفو", "bosnia", "sarajevo"] },
  { scene: "mountain", country: "Azerbaijan", words: ["أذربيجان", "اذربيجان", "ازربيجان", "باكو", "قبالة", "azerbaijan", "baku", "gabala"] },
];

/** توحيد الكتابة: الهمزات والتاء المربوطة والألف المقصورة والتشكيل وحالة الأحرف */
const norm = (t: string) =>
  t.toLowerCase().normalize("NFKD").replace(/[\u064B-\u065F\u0670\u0640\u0300-\u036f]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** كلمة كاملة أو عبارة كاملة، حتى ما تطابق «مصر» داخل «مصروف» */
const has = (text: string, words: string[]) => { const t = ` ${norm(text)} `; return words.some((w) => t.includes(` ${norm(w)} `)); };

/** مشهد نص واحد: مشهد المدينة إن وجد، ثم مشهد دولتها، ثم لا شيء */
function placeOf(text: string): { scene: TripLand; own: boolean; country: string | null } | null {
  for (const [scene, words] of CITY_SCENES) if (has(text, words)) return { scene, own: true, country: null };
  for (const c of COUNTRY_SCENES) if (has(text, c.words)) return { scene: c.scene, own: false, country: c.country };
  return null;
}

/** مشهد الرحلة ومدن الحجوزات اللي ما لها رسمة خاصة.
 *  cities مدن الحجوزات (الفنادق أولًا)، والاسم اسم الحدث.
 *  المدينة اللي لها رسمة تغلب، وإلا دولتها، وإلا مشهد المدينة العامة. وبدون أي مدينة ولا اسم دال: مشهد البحر */
export function tripPlace(cities: (string | null | undefined)[], name = ""): { land: TripLand; missing: { city: string; country: string | null }[] } {
  const list = [...new Set(cities.map((c) => (c ?? "").trim()).filter(Boolean))];
  const found = list.map((city) => ({ city, place: placeOf(city) }));
  const missing = found.filter((f) => !f.place?.own).map((f) => ({ city: f.city, country: f.place?.country ?? null }));
  // أول مدينة معروفة بالترتيب (الفندق قبل الطيران)، حتى ما تغلب مدينة رحلة العودة
  const mine = found.find((f) => f.place);
  if (mine?.place) return { land: mine.place.scene, missing };
  const named = name ? placeOf(name) : null;
  if (named) return { land: named.scene, missing };
  return { land: list.length ? "city" : "sea", missing };
}

/** مشهد الرحلة من نصوصها بالترتيب (مدن الحجوزات ثم اسم الحدث). للتوافق مع الاستدعاءات القديمة */
export function tripLand(texts: (string | null | undefined)[]): TripLand {
  const all = texts.map((t) => (t ?? "").trim()).filter(Boolean);
  if (!all.length) return "sea";
  return tripPlace(all.slice(0, -1), all[all.length - 1]).land;
}
/** مدن حجوزات الرحلة: الفنادق أولًا ثم بقية الحجوزات */
export function tripCities(bundle: EventBundle): string[] {
  const books = bundle.event.bookings ?? [];
  return [...books.filter((b) => b.kind === "hotel").map((b) => b.city), ...books.filter((b) => b.kind !== "hotel").map((b) => b.city)];
}
/** نصوص حدث الرحلة التي تدل على وجهته */
export function tripTexts(bundle: EventBundle): string[] {
  const books = bundle.event.bookings ?? [];
  return [...books.filter((b) => b.kind === "hotel").map((b) => b.city), ...books.filter((b) => b.kind !== "hotel").map((b) => b.city), bundle.event.name];
}
