// ============================================================
// مستخرج محلي للنصوص (بديل فوري بدون ذكاء اصطناعي):
// يستخرج الجهة، التاريخ، العملة، المبلغ، والتصنيف من نص فاتورة
// أو رسالة بنك أو رسالة حجز — بالعربية أو الإنجليزية.
// ============================================================

import type { CategoryKey, ParsedExpense } from "../types/budget.ts";
import { toLatinDigits } from "./phone.ts";

const CURRENCY_PATTERNS: [string, RegExp][] = [
  ["SAR", /\bSAR\b|\bSR\b|ر\.?\s?س|ريال\s*سعودي|ريال/i],
  ["USD", /\bUSD\b|US\$|\$|دولار/i],
  ["EUR", /\bEUR\b|€|يورو/i],
  ["CHF", /\bCHF\b|فرنك/i],
  ["GBP", /\bGBP\b|£|جنيه\s*إسترليني/i],
  ["AED", /\bAED\b|د\.?\s?إ|درهم/i],
  ["KWD", /\bKWD\b|د\.?\s?ك|دينار\s*كويتي/i],
  ["QAR", /\bQAR\b|ر\.?\s?ق|ريال\s*قطري/i],
  ["BHD", /\bBHD\b|دينار\s*بحريني/i],
  ["OMR", /\bOMR\b|ريال\s*عماني/i],
  ["EGP", /\bEGP\b|ج\.?\s?م|جنيه\s*مصري/i],
  ["TRY", /\bTRY\b|₺|ليرة/i],
  ["JPY", /\bJPY\b|¥|ين/i],
];

const CATEGORY_KEYWORDS: [CategoryKey, RegExp][] = [
  ["transport", /flight|airline|airways|boarding|pnr|e-?ticket number|saudia|flynas|flyadeal|emirates|qatar airways|uber|careem|taxi|bolt|train|rail|sbb|metro|rent a car|car rental|hertz|طيران|تذكرة طيران|مطار|رحلة رقم|مواصلات|توصيل|باص|حافلة|سيارة|ايجار سيارة|إيجار سيارة|أوبر|اوبر|ليموزين|حجز طيران|بطاقة صعود|تذكرة سفر|أوبر|كريم|تاكسي|قطار|تأجير سيارة|وقود|بنزين/i],
  ["lodging", /hotel|resort|booking\.com|airbnb|agoda|marriott|hilton|hyatt|accor|check-?in|check-?out|night|suite|فندق|فنادق|منتجع|إقامة|اقامة|سكن|حجز فندق|شقة|ليلة|ليالي|شاليه/i],
  ["activities", /ticket|tickets|museum|park|tour|concert|cinema|event|admission|show|riyadh season|تذكرة|تذاكر|متحف|ملاهي|ألعاب|العاب|رحلة بحرية|غوص|حديقة|جولة|حفل|سينما|فعالية|موسم|دخول/i],
  ["food", /restaurant|cafe|café|coffee|starbucks|mcdonald|kfc|pizza|burger|bakery|catering|food|dining|مطعم|مطاعم|اكل|أكل|وجبة|وجبات|مشروبات|قهوة|مقهى|قهوة|كافيه|مخبز|ضيافة|بوفيه|عشاء|غداء|فطور|حلويات|كيك/i],
  ["supplies", /supermarket|market|store|amazon|noon|ikea|pharmacy|decor|balloon|gift|سوبرماركت|بقالة|مشتريات|متجر|صيدلية|زينة|بالونات|هدية|هدايا|تجهيزات|أدوات/i],
];

const TOTAL_KEYWORDS = /(grand\s*total|total\s*(?:amount|due|paid|price)?|amount\s*(?:due|paid)?|balance\s*due|الإجمالي|الاجمالي|المجموع|المبلغ\s*الإجمالي|إجمالي\s*المبلغ|المبلغ|اجمالي|بمبلغ|قيمة)/i;

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  يناير: 1, فبراير: 2, مارس: 3, أبريل: 4, ابريل: 4, مايو: 5, يونيو: 6, يوليو: 7, أغسطس: 8, اغسطس: 8, سبتمبر: 9, أكتوبر: 10, اكتوبر: 10, نوفمبر: 11, ديسمبر: 12,
};

const KNOWN_VENDORS = [
  "Saudia", "flynas", "flyadeal", "Emirates", "Qatar Airways", "Turkish Airlines", "Lufthansa", "SWISS", "Booking.com", "Airbnb", "Agoda",
  "Marriott", "Hilton", "Hyatt", "Hertz", "Uber", "Careem", "Starbucks", "McDonald's", "KFC", "Amazon", "Noon", "IKEA", "SBB",
];

const pad = (n: number) => String(n).padStart(2, "0");

function validDate(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function extractDate(text: string): string | null {
  let m = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2}|\d{2})\b/);
  if (m) return validDate(+m[3], +m[2], +m[1]); // افتراض يوم/شهر/سنة
  m = text.match(/\b(\d{1,2})\s+([A-Za-z]{3,9}|[؀-ۿ]{3,7})\.?,?\s+(20\d{2})\b/);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase().slice(0, m[2].match(/[a-z]/i) ? 3 : undefined)] ?? MONTHS[m[2].toLowerCase()];
    if (mon) return validDate(+m[3], mon, +m[1]);
  }
  m = text.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(20\d{2})\b/);
  if (m) {
    const mon = MONTHS[m[1].toLowerCase().slice(0, 3)];
    if (mon) return validDate(+m[3], mon, +m[2]);
  }
  return null;
}

export function extractCurrency(text: string): string | null {
  const codes = new Set(text.toUpperCase().match(/\b(?:SAR|USD|EUR|CHF|GBP|AED|KWD|QAR|BHD|OMR|EGP|TRY|JPY)\b/g) ?? []);
  if (codes.size) return codes.size === 1 ? [...codes][0] : null;
  const normalized = text.replace(/[\u064b-\u065f]/g,"");
  const named = [["OMR",/ريال\s*عماني/],["QAR",/ريال\s*قطري/],["SAR",/ريال\s*سعودي/],["EGP",/جنيه\s*مصري/],["KWD",/دينار\s*كويتي/],["BHD",/دينار\s*بحريني/]] as const;
  const names=named.filter(([,re])=>re.test(normalized));
  if(names.length)return names.length===1?names[0][0]:null;
  const matches=CURRENCY_PATTERNS.filter(([,re])=>new RegExp("(?<![\\p{L}])(?:"+re.source+")(?![\\p{L}])","iu").test(normalized));
  return matches.length===1?matches[0][0]:null;
}

const NUM_RE = /\d+(?:[.,،٬٫]\d+)*/g;
function toNumber(raw:string,cur:string|null) {
  const s=raw.replace(/،/g,",");
  const three=["OMR","BHD","KWD"].includes(cur||"");
  if (/^\d{1,3}(٬\d{3})+([٫.]\d{1,3})?$/.test(s))return Number(s.replaceAll("٬","").replace("٫","."));
  if (/^\d+(٫\d{1,3})?$/.test(s))return Number(s.replace("٫","."));
  if (/^\d{1,3}(,\d{3})+\.\d{1,3}$/.test(s))return Number(s.replaceAll(",",""));
  if (/^\d{1,3}(\.\d{3})+,\d{1,3}$/.test(s))return Number(s.replaceAll(".","").replace(",","."));
  if (/^\d+[.,]\d{1,2}$/.test(s)|| (three&&/^\d+\.\d{3}$/.test(s))) return Number(s.replace(",","."));
  if (/^\d{1,3}(,\d{3})+$/.test(s)&&!three)return Number(s.replaceAll(",",""));
  return NaN;
}

interface Candidate { value: number; score: number }

export function extractAmount(text: string): number | null {
  text = toLatinDigits(text);
  const currency=extractCurrency(text);
  let unclear=false;
  const lines = text.split(/\r?\n/);
  const candidates: Candidate[] = [];
  lines.forEach((line, li) => {
    // تجاهل أرقام البطاقات والهواتف والتواريخ
    const clean = line
      .replace(/\*{2,}\s*\d+/g, " ")
      .replace(/\b20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}\b/g, " ")
      .replace(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/g, " ")
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ")
      .replace(/\+?\d{9,}/g, " ");
    const isTotal = TOTAL_KEYWORDS.test(clean);
    const hasCurrency = CURRENCY_PATTERNS.some(([, re]) => re.test(clean));
    const isSubOrTax = /sub\s*total|vat|tax|ضريبة|المجموع\s*الفرعي|خصم|discount/i.test(clean);
    for (const m of clean.matchAll(NUM_RE)) {
      const v = toNumber(m[0],currency);
      if(!Number.isFinite(v)&&isTotal&&!isSubOrTax) unclear=true;
      if (!Number.isFinite(v) || v <= 0 || v > 10_000_000) continue;
      let score = 0;
      if (isTotal) score += 5;
      if (/grand\s*total|الإجمالي|الاجمالي|المبلغ الإجمالي|total due|amount paid|بمبلغ/i.test(clean)) score += 3;
      if (hasCurrency) score += 2;
      if (/[.٫,]/.test(m[0])) score += 1;
      if (isSubOrTax) score -= 4;
      if (v < 1) score -= 2;
      if (Number.isInteger(v) && v >= 1900 && v <= 2100 && !/[.٫,]/.test(m[0])) score -= 3; // يشبه سنة
      score += li / Math.max(1, lines.length); // الإجمالي غالباً في الأسفل
      candidates.push({ value: v, score });
    }
  });
  if (unclear || candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score || b.value - a.value);
  return candidates[0].value;
}

export function extractCategory(text: string): CategoryKey | null {
  let best: { key: CategoryKey; hits: number } | null = null;
  for (const [key, re] of CATEGORY_KEYWORDS) {
    const g = new RegExp(re.source, "gi");
    const hits = (text.match(g) || []).length;
    if (hits > 0 && (best == null || hits > best.hits)) best = { key, hits };
  }
  return best?.key ?? null;
}

export function extractVendor(text: string): string | null {
  for (const v of KNOWN_VENDORS) {
    if (new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(text)) return v;
  }
  const patterns = [
    /(?:لدى|عند|في متجر|التاجر|المتجر)\s*[:：]?\s*([^\n،,\d]{2,40})/,
    /(?:merchant|at|from|vendor|seller|store)\s*[:：]?\s+([A-Za-z][^\n,\d]{1,40})/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const v = m[1].replace(/\s+(في|on|بتاريخ|date)\b.*$/i, "").trim();
      if (v.length >= 2) return v;
    }
  }
  const first = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l.length >= 3 && /[A-Za-z؀-ۿ]/.test(l) && !/\d{4,}/.test(l));
  return first ? first.slice(0, 40) : null;
}

const CATEGORY_TITLE: Record<CategoryKey, string> = {
  transport: "حجز طيران / مواصلات",
  lodging: "حجز إقامة",
  activities: "تذاكر وفعاليات",
  food: "مطعم وضيافة",
  supplies: "مشتريات وتجهيزات",
};

/** المستخرج المحلي الكامل */
export function parseExpenseText(rawText: string): ParsedExpense {
  const text = toLatinDigits(rawText || "").replace(/\u00a0/g, " ");
  const amount = extractAmount(text);
  const currency = extractCurrency(text);
  const date = extractDate(text);
  const categoryKey = extractCategory(text);
  const vendor = extractVendor(text);
  const found = [amount, currency, date, categoryKey, vendor].filter((x) => x != null).length;
  return {
    vendor,
    title: vendor ? `${categoryKey ? CATEGORY_TITLE[categoryKey] : "مصروف"} — ${vendor}` : categoryKey ? CATEGORY_TITLE[categoryKey] : null,
    date,
    currency,
    amount,
    categoryKey,
    confidence: found >= 4 ? "high" : found >= 2 ? "medium" : "low",
    source: "local",
    rawTextPreview: text.slice(0, 400),
  };
}
