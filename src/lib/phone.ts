// ============================================================
// تطبيع أرقام الجوالات والتحقق منها (صيغة E.164)
// ============================================================

export const DEFAULT_COUNTRY_CODE = "966";

export interface CountryOption {
  code: string; // بدون +
  name: string;
  flag: string;
  /** طول الرقم الوطني بدون الصفر البادئ */
  nationalLength: number[];
}

export const COUNTRY_OPTIONS: CountryOption[] = [
  { code: "966", name: "السعودية", flag: "🇸🇦", nationalLength: [9] },
  { code: "971", name: "الإمارات", flag: "🇦🇪", nationalLength: [9] },
  { code: "965", name: "الكويت", flag: "🇰🇼", nationalLength: [8] },
  { code: "974", name: "قطر", flag: "🇶🇦", nationalLength: [8] },
  { code: "973", name: "البحرين", flag: "🇧🇭", nationalLength: [8] },
  { code: "968", name: "عُمان", flag: "🇴🇲", nationalLength: [8] },
  { code: "20", name: "مصر", flag: "🇪🇬", nationalLength: [10] },
  { code: "962", name: "الأردن", flag: "🇯🇴", nationalLength: [9] },
  { code: "1", name: "أمريكا/كندا", flag: "🇺🇸", nationalLength: [10] },
  { code: "44", name: "بريطانيا", flag: "🇬🇧", nationalLength: [10] },
  { code: "964", name: "العراق", flag: "🇮🇶", nationalLength: [10] },
  { code: "961", name: "لبنان", flag: "🇱🇧", nationalLength: [7, 8] },
  { code: "963", name: "سوريا", flag: "🇸🇾", nationalLength: [9] },
  { code: "970", name: "فلسطين", flag: "🇵🇸", nationalLength: [9] },
  { code: "967", name: "اليمن", flag: "🇾🇪", nationalLength: [9] },
  { code: "249", name: "السودان", flag: "🇸🇩", nationalLength: [9] },
  { code: "218", name: "ليبيا", flag: "🇱🇾", nationalLength: [9] },
  { code: "216", name: "تونس", flag: "🇹🇳", nationalLength: [8] },
  { code: "213", name: "الجزائر", flag: "🇩🇿", nationalLength: [9] },
  { code: "212", name: "المغرب", flag: "🇲🇦", nationalLength: [9] },
  { code: "90", name: "تركيا", flag: "🇹🇷", nationalLength: [10] },
  { code: "92", name: "باكستان", flag: "🇵🇰", nationalLength: [10] },
  { code: "91", name: "الهند", flag: "🇮🇳", nationalLength: [10] },
  { code: "880", name: "بنغلاديش", flag: "🇧🇩", nationalLength: [10] },
  { code: "62", name: "إندونيسيا", flag: "🇮🇩", nationalLength: [9, 10, 11, 12] },
  { code: "60", name: "ماليزيا", flag: "🇲🇾", nationalLength: [9, 10] },
  { code: "63", name: "الفلبين", flag: "🇵🇭", nationalLength: [10] },
  { code: "49", name: "ألمانيا", flag: "🇩🇪", nationalLength: [10, 11] },
  { code: "33", name: "فرنسا", flag: "🇫🇷", nationalLength: [9] },
  { code: "34", name: "إسبانيا", flag: "🇪🇸", nationalLength: [9] },
  { code: "39", name: "إيطاليا", flag: "🇮🇹", nationalLength: [9, 10] },
  { code: "41", name: "سويسرا", flag: "🇨🇭", nationalLength: [9] },
  { code: "31", name: "هولندا", flag: "🇳🇱", nationalLength: [9] },
  { code: "61", name: "أستراليا", flag: "🇦🇺", nationalLength: [9] },
];

/** بقية دول العالم: رمز ISO ثم رمز الاتصال. اسم الدولة من المتصفح نفسه بلغة الواجهة، فلا نحمّل قائمة أسماء */
const REST = "AF93 AL355 AD376 AO244 AR54 AM374 AW297 AT43 AZ994 BY375 BE32 BZ501 BJ229 BT975 BO591 BA387 BW267 BR55 BN673 BG359 BF226 BI257 CV238 KH855 CM237 CF236 TD235 CL56 CN86 CO57 KM269 CG242 CD243 CR506 CI225 HR385 CU53 CY357 CZ420 DK45 DJ253 EC593 SV503 GQ240 ER291 EE372 SZ268 ET251 FJ679 FI358 GA241 GM220 GE995 GH233 GR30 GT502 GN224 GW245 GY592 HT509 HN504 HK852 HU36 IS354 IR98 IE353 IL972 JP81 KE254 KI686 XK383 KG996 LA856 LV371 LS266 LR231 LI423 LT370 LU352 MO853 MG261 MW265 MV960 ML223 MT356 MH692 MR222 MU230 MX52 FM691 MD373 MC377 MN976 ME382 MZ258 MM95 NA264 NR674 NP977 NZ64 NI505 NE227 NG234 KP850 MK389 NO47 PW680 PA507 PG675 PY595 PE51 PL48 PT351 RO40 RU7 RW250 WS685 SM378 ST239 SN221 RS381 SC248 SL232 SG65 SK421 SI386 SB677 SO252 ZA27 KR82 SS211 LK94 SR597 SE46 TW886 TJ992 TZ255 TH66 TL670 TG228 TO676 TM993 TV688 UG256 UA380 UY598 UZ998 VU678 VE58 VN84 ZM260 ZW263";
export const MORE_COUNTRIES: { iso: string; code: string }[] = REST.split(" ").map((x) => ({ iso: x.slice(0, 2), code: x.slice(2) }));

const flagOf = (iso: string): string => String.fromCodePoint(...[...iso].map((c) => 0x1f1a5 + c.charCodeAt(0)));

/** قائمة بقية الدول للعرض، مرتبة بالاسم */
export function moreCountryOptions(lang: string): { code: string; name: string; flag: string }[] {
  let names: Intl.DisplayNames | null = null;
  try { names = new Intl.DisplayNames([lang], { type: "region" }); } catch { /* متصفح قديم: نعرض رمز الدولة */ }
  return MORE_COUNTRIES.map((c) => ({ code: c.code, name: names?.of(c.iso) ?? c.iso, flag: flagOf(c.iso) })).sort((a, b) => a.name.localeCompare(b.name, lang));
}

/** رمز اتصال رقم مطبّع: أطول رمز مطابق من كل الدول */
export function countryCodeOf(normalized: string | null | undefined): string | null {
  const d = (normalized ?? "").replace(/^\+/, "");
  if (!d) return null;
  return [...COUNTRY_OPTIONS, ...MORE_COUNTRIES].map((c) => c.code).filter((c) => d.startsWith(c)).sort((a, b) => b.length - a.length)[0] ?? null;
}

// دولة صاحب الحساب: من يكتب رقم صديقه بصيغته المحلية يقصد دولته هو، لا السعودية دائمًا
let home = DEFAULT_COUNTRY_CODE;
export const homeCountry = (): string => home;
export function setHomeCountry(ownPhone: string | null | undefined): void {
  home = countryCodeOf(ownPhone) ?? DEFAULT_COUNTRY_CODE;
}

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN = "۰۱۲۳۴۵۶۷۸۹";

/** تحويل الأرقام العربية والفارسية إلى أرقام إنجليزية */
export function toLatinDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const a = ARABIC_INDIC.indexOf(ch);
    if (a >= 0) { out += String(a); continue; }
    const p = PERSIAN.indexOf(ch);
    if (p >= 0) { out += String(p); continue; }
    out += ch;
  }
  return out;
}

/**
 * تطبيع رقم الجوال إلى صيغة E.164 (مثل +966501234567).
 * يدعم: الأرقام العربية، المسافات والشرطات والأقواس، البادئة 00، الصفر المحلي البادئ،
 * والرقم المكتوب برمز الدولة بدون +.
 * يعيد null إذا لم يكن الإدخال رقماً صالحاً.
 */
export function normalizePhone(input: string, defaultCountryCode: string = home): string | null {
  if (!input) return null;
  let s = toLatinDigits(input.trim());
  const hasPlus = s.startsWith("+");
  s = s.replace(/[^\d]/g, "");
  if (!s) return null;

  let full: string;
  if (hasPlus) {
    full = s;
  } else if (s.startsWith("00")) {
    full = s.slice(2);
  } else {
    const country = COUNTRY_OPTIONS.find((c) => c.code === defaultCountryCode);
    // كتب رمز دولة معروفة بدون + (مثل 966501234567 أو 96891234567)
    const withCode = detectCountryPrefix(s);
    if (withCode && !(country && s.length === country.nationalLength[0])) {
      full = s;
    } else if (s.startsWith(defaultCountryCode) && s.length > defaultCountryCode.length + 6) {
      full = s;
    } else {
      // رقم محلي: إزالة الأصفار البادئة (مثل 0501234567 → 501234567)
      const national = s.replace(/^0+/, "");
      full = defaultCountryCode + national;
      if (country && !country.nationalLength.includes(national.length) && national.length < 6) {
        return null;
      }
    }
  }

  // إزالة الصفر الزائد بعد رمز الدولة (مثل +9660501234567)
  for (const c of COUNTRY_OPTIONS) {
    if (full.startsWith(c.code + "0")) {
      const rest = full.slice(c.code.length).replace(/^0+/, "");
      if (c.nationalLength.includes(rest.length)) {
        full = c.code + rest;
        break;
      }
    }
  }

  if (full.length < 8 || full.length > 15) return null;
  return "+" + full;
}

/** يكتشف رمز دولة معروفة في بداية رقم مكتوب بدون + إذا كان طول الباقي مطابقاً */
export function detectCountryPrefix(digits: string): CountryOption | null {
  const sorted = [...COUNTRY_OPTIONS].sort((a, b) => b.code.length - a.code.length);
  for (const c of sorted) {
    if (!digits.startsWith(c.code)) continue;
    const rest = digits.slice(c.code.length).replace(/^0+/, "");
    if (c.nationalLength.includes(rest.length) && c.code.length > 1) return c;
  }
  return null;
}

/** رمز الدولة الافتراضي حسب المنطقة الزمنية للجهاز */
export function guessCountryCode(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const map: Record<string, string> = {
      "Asia/Riyadh": "966", "Asia/Dubai": "971", "Asia/Kuwait": "965", "Asia/Qatar": "974",
      "Asia/Bahrain": "973", "Asia/Muscat": "968", "Africa/Cairo": "20", "Asia/Amman": "962", "Europe/London": "44",
      "Asia/Baghdad": "964", "Asia/Beirut": "961", "Asia/Damascus": "963", "Asia/Gaza": "970", "Asia/Hebron": "970", "Asia/Aden": "967",
      "Africa/Khartoum": "249", "Africa/Tripoli": "218", "Africa/Tunis": "216", "Africa/Algiers": "213", "Africa/Casablanca": "212",
      "Europe/Istanbul": "90", "Asia/Karachi": "92", "Asia/Kolkata": "91", "Asia/Dhaka": "880", "Asia/Jakarta": "62",
      "Asia/Kuala_Lumpur": "60", "Asia/Manila": "63", "Europe/Berlin": "49", "Europe/Paris": "33", "Europe/Madrid": "34",
      "Europe/Rome": "39", "Europe/Zurich": "41", "Europe/Amsterdam": "31", "Australia/Sydney": "61",
    };
    if (map[tz]) return map[tz];
    // منطقة زمنية خارج القائمة: دولة لغة الجهاز (مثل de-AT) أدق من افتراض السعودية
    const region = tz && tz !== "UTC" ? (navigator.languages ?? [navigator.language]).map((l) => l.split("-").find((x) => /^[A-Z]{2}$/.test(x))).find((r) => MORE_COUNTRIES.some((c) => c.iso === r)) : undefined;
    if (region) return MORE_COUNTRIES.find((c) => c.iso === region)!.code;
    if (tz.startsWith("America/")) return "1";
  } catch {
    /* ignore */
  }
  return DEFAULT_COUNTRY_CODE;
}

/** سبب رفض الرقم (للعرض للمستخدم) أو null إذا كان صالحاً */
export function phoneProblem(input: string, countryCode: string): string | null {
  const digits = toLatinDigits(input).replace(/[^\d]/g, "");
  if (!digits) return null;
  const n = normalizePhone(input, countryCode);
  if (isValidPhone(n)) return null;
  const d = (n ?? "").replace(/^\+/, "");
  const sorted = [...COUNTRY_OPTIONS].sort((a, b) => b.code.length - a.code.length);
  const country = sorted.find((c) => d.startsWith(c.code)) ?? COUNTRY_OPTIONS.find((c) => c.code === countryCode);
  if (!country || !d.startsWith(country.code)) return "تحقق من الرقم";
  const national = d.slice(country.code.length);
  if (country.code === "966" && national.length === 9 && !national.startsWith("5")) {
    return "الجوال السعودي يبدأ بـ 05 — إذا رقمك من دولة ثانية غيّر رمز الدولة";
  }
  return `رقم ${country.name} يتكون من ${country.nationalLength[0]} أرقام بعد رمز الدولة — تأكد من الرقم أو غيّر رمز الدولة`;
}

/** هل الرقم المطبّع صالح؟ (يتحقق من الطول حسب الدولة إن كانت معروفة) */
export function isValidPhone(normalized: string | null | undefined): boolean {
  if (!normalized || !/^\+\d{8,15}$/.test(normalized)) return false;
  const digits = normalized.slice(1);
  // نطابق أطول رمز دولة أولاً
  const sorted = [...COUNTRY_OPTIONS].sort((a, b) => b.code.length - a.code.length);
  const country = sorted.find((c) => c.code === countryCodeOf(normalized));
  if (!country) return true; // دولة لا نعرف طول أرقامها: نقبل الطول العام
  const national = digits.slice(country.code.length);
  if (!country.nationalLength.includes(national.length)) return false;
  if (country.code === "966") return /^5\d{8}$/.test(national); // جوال سعودي يبدأ بـ 5
  return true;
}

/** تنسيق للعرض: +966 50 123 4567 */
export function formatPhoneDisplay(normalized: string | null | undefined): string {
  if (!normalized) return "";
  const digits = normalized.replace(/^\+/, "");
  const sorted = [...COUNTRY_OPTIONS].sort((a, b) => b.code.length - a.code.length);
  const country = sorted.find((c) => c.code === countryCodeOf(normalized));
  if (!country) {
    const code = countryCodeOf(normalized);
    return code ? `+${code} ${digits.slice(code.length).replace(/(\d{3})(?=\d{3,})/g, "$1 ")}` : normalized;
  }
  const n = digits.slice(country.code.length);
  const parts = n.length === 9 ? [n.slice(0, 2), n.slice(2, 5), n.slice(5)] : n.length === 10 ? [n.slice(0, 3), n.slice(3, 6), n.slice(6)] : [n.slice(0, 4), n.slice(4)];
  return `+${country.code} ${parts.join(" ")}`;
}

/** هل النص المُدخل يبدو كرقم جوال (للبحث بالجوال أو بالاسم) */
export function looksLikePhone(query: string): boolean {
  const s = toLatinDigits(query).replace(/[\s\-()]/g, "");
  return /^\+?\d{6,}$/.test(s);
}
