import { getLang } from "./i18n.ts";
import { currencyDecimals } from "./accounting.ts";

const dateFormats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(): Intl.DateTimeFormat {
  const lang = getLang();
  let f = dateFormats.get(lang);
  if (!f) {
    f = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "short", year: "numeric" });
    dateFormats.set(lang, f);
  }
  return f;
}
const formats = new Map<string,Intl.NumberFormat>();
function numberFormat(min:number,max:number){
  const key=min+"-"+max;
  let fmt=formats.get(key);
  if (!fmt) {
    fmt=new Intl.NumberFormat("en-US",{minimumFractionDigits:min,maximumFractionDigits:max});
    formats.set(key,fmt);
  }
  return fmt;
}
// تنسيق المبالغ والتواريخ والنسب للعرض بالعربية

const CURRENCY_AR: Record<string, string> = {
  SAR: "ر.س", USD: "$", EUR: "€", CHF: "CHF", GBP: "£", AED: "د.إ", KWD: "د.ك",
  QAR: "ر.ق", BHD: "د.ب", OMR: "ر.ع", EGP: "ج.م", TRY: "₺", JPY: "¥",
};

// بالإنجليزي: الرموز المعروفة عالميًا، وغيرها بالرمز الدولي (SAR)
const CURRENCY_EN: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", JPY: "¥", TRY: "₺" };

export function currencySymbol(code: string): string {
  if (getLang() === "en") return CURRENCY_EN[code] ?? code;
  return CURRENCY_AR[code] ?? code;
}

/** 15,000.50 ر.س — نستخدم أرقاماً إنجليزية لسهولة القراءة والنسخ */
export function formatMoney(amount: number, currency = "SAR", opts: { decimals?: boolean } = {}): string {
  return `${formatAmount(amount, currency, opts)} ${currencySymbol(currency)}`;
}

/** المبلغ بدون رمز العملة وبنفس دقة formatMoney: هللات فقط إذا وُجدت */
export function formatAmount(amount: number, currency = "SAR", opts: { decimals?: boolean } = {}): string {
  const v = Number.isFinite(amount) ? amount : 0;
  const precision = currencyDecimals(currency);
  const scaled = Math.round(v * 10 ** precision) / 10 ** precision;
  const hasFraction = !Number.isInteger(scaled);
  const digits = opts.decimals === false ? 0 : hasFraction ? precision : 0;
  return numberFormat(digits,digits).format(scaled);
}

export function formatNumber(v: number, maxFraction = 2): string {
  return numberFormat(0,maxFraction).format(Number.isFinite(v) ? v : 0);
}

export function formatPercent(v: number | null): string {
  if (v == null) return "—";
  const sign = v > 0 ? "+" : "";
  return `${sign}${formatNumber(v, 1)}%`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return dateFormat().format(d);
}

/** تحويل نص رقمي (قد يحتوي أرقاماً عربية وفواصل) إلى رقم */
export function parseAmountInput(raw: string): number | null {
  let latin = raw
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/٫/g, ".")
    .replace(/[،]/g,",").replace(/[٬\s]/g,"");
  // A lone comma before three digits may mean thousands or thousandths.
  if (/^-?\d{1,3},\d{3}$/.test(latin)) return null;
  if (/^\d{1,3}(\.\d{3})+,\d{1,3}$/.test(latin)) latin=latin.replaceAll(".","").replace(",",".");
  else if (/^-?\d+,\d{1,2}$/.test(latin)) latin=latin.replace(",",".");
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(latin)) latin=latin.replaceAll(",","");
  if (latin === "" || latin === "-") return null;
  const n = Number(latin);
  return Number.isFinite(n) ? n : null;
}


const hijriFormats = new Map<string, Intl.DateTimeFormat>();
/** التاريخ الهجري (أم القرى) الموافق لتاريخ ميلادي yyyy-mm-dd، مثل «4 رجب 1448 هـ» */
export function hijriLabel(iso: string | null | undefined, lang: "ar" | "en" = getLang()): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const d = new Date(iso + "T12:00:00");
  if (Number.isNaN(d.getTime())) return "";
  let f = hijriFormats.get(lang);
  if (!f) {
    f = new Intl.DateTimeFormat(lang === "en" ? "en-u-ca-islamic-umalqura" : "ar-SA-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "long", year: "numeric" });
    hijriFormats.set(lang, f);
  }
  return f.format(d);
}
