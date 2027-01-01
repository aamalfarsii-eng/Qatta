// قراءة رسالة البنك لصفحة مصروف البيت: مصروف ولا دخل، المبلغ، من مين أو لمين، والتاريخ.
// كلها على الجهاز بدون خادم.

import { extractCurrency, extractDate } from "./parseExpense.ts";
import { toLatinDigits } from "./phone.ts";

export interface BankSms {
  /** in: دخل (حوالة واردة، إيداع، راتب، استرداد). out: مصروف. null: ما اتضح */
  direction: "in" | "out" | null;
  amount: number | null;
  currency: string | null;
  /** YYYY-MM-DD */
  date: string | null;
  /** التاجر في المصروف، والمرسل في الدخل */
  party: string | null;
  /** نوع العملية كما في أول سطر، مثل «حوالة واردة محلية» */
  label: string | null;
}

const IN_WORDS = /حوال[ةه]\s*وارد|وارد[ةه]?|إيداع|ايداع|استلام|مستلم|راتب|رواتب|استرداد|مسترجع|إرجاع|ارجاع|incoming|received|credited|credit\b|deposit|salary|refund/i;
const OUT_WORDS = /شراء|مشتريات|خصم|سحب|صادر[ةه]?|دفع|سداد|تسديد|purchase|debit|debited|withdraw|payment|paid|outgoing|pos\b/i;
const AMOUNT_LINE = /مبلغ|المبلغ|بمبلغ|قيمة|amount|amt/i;
const SKIP_LINE = /رصيد|الرصيد|المتاح|متاح|balance|available|avail|رسوم|fees?\b|vat|ضريبة|حد\s*ائتمان|limit/i;
const FROM_KEYS = /(?:^|\n)\s*(?:من|المرسل|المحول|اسم\s*المرسل|from|sender|by)\s*[:：]\s*([^\n]+)/i;
const TO_KEYS = /(?:^|\n)\s*(?:لدى|عند|التاجر|المتجر|المستفيد|اسم\s*المستفيد|إلى|الى|لـ|at|merchant|to|beneficiary|payee)\s*[:：]\s*([^\n]+)/i;
// الراجحي وغيره: «لدىTamara69» بدون مسافة ولا نقطتين
const TIGHT_TO = /(?:^|\n)\s*(?:لدى|عند)\s*[:：]?\s*([^\n]+)/i;
// «ب12-31 20:02»: شهر-يوم بدون سنة، وبعده الوقت
const SHORT_DATE = /(?:^|[\sبفي:])(\d{1,2})[-/](\d{1,2})(?=\s+\d{1,2}:\d{2}|\s*$|\s*\n)/m;
/** عناوين عامة لنوع العملية ما تصلح وصفًا: «شراء انترنت» شراء أونلاين مو فاتورة نت */
const GENERIC_LABEL = /^(?:شراء|مشتريات|purchase|pos|سحب|خصم|عملية|دفع|سداد)(?:\s|$)|نقاط\s*البيع|عبر\s*الإنترنت|انترنت$|online/i;
const INLINE_TO = /(?:لدى|عند|at)\s+([^\n،,:؛;]{2,40}?)(?=\s+(?:في|بتاريخ|on|بمبلغ|مبلغ)\b|[\n،,؛;]|$)/i;
const INLINE_FROM = /(?:من|from)\s+([^\n،,:؛;\d]{2,40}?)(?=\s+(?:في|بتاريخ|on|بمبلغ|مبلغ|إلى|الى|to)\b|[\n،,؛;]|$)/i;

const NUM = /\d{1,3}(?:[,٬]\d{3})+(?:[.٫]\d{1,3})?|\d+(?:[.٫]\d{1,3})?/g;

/** تاريخ بدون سنة: أقرب سنة ما يصير فيها التاريخ بالمستقبل */
function shortDate(text: string, today = new Date()): string | null {
  const m = text.match(SHORT_DATE);
  if (!m) return null;
  let a = +m[1], b = +m[2];
  // أغلب رسائل البنوك السعودية شهر-يوم، وإذا الأول أكبر من 12 فهو اليوم
  let month = a, day = b;
  if (a > 12 && b <= 12) { month = b; day = a; }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let year = today.getFullYear();
  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = (y: number) => `${y}-${pad(month)}-${pad(day)}`;
  const todayIso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  if (iso(year) > todayIso) year -= 1;
  const d = new Date(`${iso(year)}T00:00:00Z`);
  return d.getUTCMonth() + 1 === month ? iso(year) : null;
}

/** أول رسالة لو انلصق أكثر من وحدة مفصولة بسطر فاضي */
export function firstMessage(text: string): string {
  const blocks = text.split(/\n\s*\n+/).map((b) => b.trim()).filter(Boolean);
  const withAmount = blocks.filter((b) => /\d/.test(b) && (OUT_WORDS.test(b) || IN_WORDS.test(b)));
  return withAmount.length > 1 ? withAmount[0] : text;
}

/** الوصف المناسب من الرسالة: التاجر أو المرسل، وإلا نوع العملية لو كان يوصف شي */
export function smsNote(sms: Pick<BankSms, "party" | "label">): string {
  if (sms.party) return sms.party;
  return sms.label && !GENERIC_LABEL.test(sms.label) ? sms.label : "";
}

function num(raw: string): number {
  return Number(raw.replace(/[,٬]/g, "").replace("٫", "."));
}

/** اسم يصلح كجهة: مو رقم حساب أو بطاقة ولا تاريخ */
function cleanParty(raw: string | undefined): string | null {
  if (!raw) return null;
  const v = raw.replace(/\s+/g, " ").replace(/[;؛|].*$/, "").trim();
  if (v.length < 2) return null;
  if (/^[\s*xX#\d.-]+$/.test(v)) return null; // **1234 أو رقم حساب
  if (/بطاقة|card|حساب|account|iban|آيبان|ايبان/i.test(v) && /\d{3,}/.test(v)) return null;
  return v.slice(0, 40);
}

function amountOf(text: string): number | null {
  // سطر سطر، والرسالة اللي في سطر واحد تنقسم عند نهاية الجملة عشان الرصيد ما يختلط بالمبلغ
  const lines = text.split(/\r?\n|\.\s+|[;؛]/);
  let best: { v: number; score: number } | null = null;
  for (const [i, line] of lines.entries()) {
    if (SKIP_LINE.test(line)) continue;
    const clean = line
      .replace(/\*+\s*\d+/g, " ")
      .replace(/\b20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}\b/g, " ")
      .replace(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/g, " ")
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ")
      .replace(/\d{9,}/g, " ");
    const amountLine = AMOUNT_LINE.test(clean);
    const currency = /\bSAR\b|\bSR\b|ر\.?\s?س|ريال|\bUSD\b|\$|\bAED\b|\bEUR\b/i.test(clean);
    for (const m of clean.matchAll(NUM)) {
      const v = num(m[0]);
      if (!Number.isFinite(v) || v <= 0 || v > 10_000_000) continue;
      let score = 0;
      if (amountLine) score += 6;
      if (currency) score += 3;
      if (/[.٫]/.test(m[0])) score += 1;
      if (Number.isInteger(v) && v >= 1900 && v <= 2100 && !currency && !amountLine) score -= 3;
      if (v < 1) score -= 2;
      score -= i * 0.01;
      if (!best || score > best.score) best = { v, score };
    }
  }
  return best && best.score > 0 ? best.v : null;
}

export function parseBankSms(raw: string, today?: Date): BankSms {
  const text = firstMessage(toLatinDigits(raw || "").replace(/\u00a0/g, " ").replace(/\r/g, "").trim());
  const first = text.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  const inAt = text.search(IN_WORDS);
  const outAt = text.search(OUT_WORDS);
  const direction: BankSms["direction"] = inAt < 0 && outAt < 0 ? null : inAt < 0 ? "out" : outAt < 0 ? "in" : inAt <= outAt ? "in" : "out";
  const from = cleanParty(text.match(FROM_KEYS)?.[1]) ?? cleanParty(text.match(INLINE_FROM)?.[1]);
  const to = cleanParty(text.match(TO_KEYS)?.[1]) ?? cleanParty(text.match(TIGHT_TO)?.[1]) ?? cleanParty(text.match(INLINE_TO)?.[1]);
  // في الدخل الجهة هي المرسل، وفي المصروف التاجر، وبعض البنوك تكتب التاجر بعد «من»
  const party = direction === "in" ? from ?? to : to ?? from;
  const label = first && !/^\s*(?:مبلغ|amount|بطاقة|card)/i.test(first) && first.length <= 40 && !/\d{3,}/.test(first) ? first.replace(/[:：]$/, "") : null;
  return { direction, amount: amountOf(text), currency: extractCurrency(text), date: extractDate(text) ?? shortDate(text, today), party, label };
}
