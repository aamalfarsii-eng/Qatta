// الدخول برمز SMS: التحقق من الرقم، ترجمة الأخطاء، وحدود الإرسال والمحاولات على الجهاز.
// الإرسال الفعلي يتم عبر Supabase Auth (Send SMS Hook إلى توكيد). لا مفاتيح هنا.

import { isValidPhone, normalizePhone } from "./phone.ts";

export const OTP_LENGTH = 6;
export const RESEND_SECONDS = 60;
/** أقصى عدد رسائل لنفس الرقم من هذا الجهاز خلال ساعة (كل رسالة 0.09 ريال) */
export const MAX_SENDS_PER_HOUR = 3;
/** بعد هذا العدد من الرموز الخاطئة يُقفل الإدخال مؤقتًا */
export const MAX_WRONG_CODES = 5;
export const LOCK_MINUTES = 10;

/** المرحلة الأولى: أرقام الجوال السعودية فقط (+9665xxxxxxxx) */
export function saudiMobile(input: string): string | null {
  const n = normalizePhone(input, "966");
  return n && /^\+9665\d{8}$/.test(n) && isValidPhone(n) ? n : null;
}

export type OtpErrorKind = "phone" | "expired" | "rate" | "unavailable" | "no_account" | "locked" | "unknown";

export class OtpError extends Error {
  kind: OtpErrorKind;
  constructor(kind: OtpErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

/** ترجمة أخطاء Supabase إلى رسائل عربية دون عرض النص الخام */
export function otpError(raw: { message?: string; code?: string; status?: number } | null | undefined): OtpError {
  const m = `${raw?.code ?? ""} ${raw?.message ?? ""}`.toLowerCase();
  if (/otp_expired|expired|invalid.*token|token.*invalid|otp.*invalid/.test(m)) return new OtpError("expired", "الرمز غير صحيح أو انتهت صلاحيته. اطلب رمزًا جديدًا إذا مرّت دقيقة.");
  if (/signups? not allowed|otp_disabled.*signup|user not found/.test(m)) return new OtpError("no_account", "لا يوجد حساب مربوط بهذا الرقم للدخول برسالة.");
  if (/rate|too many|for security purposes|429/.test(m) || raw?.status === 429) return new OtpError("rate", "طلبات كثيرة على هذا الرقم. انتظر قليلًا ثم حاول.");
  if (/invalid.*phone|phone.*invalid|validation_failed/.test(m)) return new OtpError("phone", "رقم الجوال غير صحيح. اكتب رقمًا سعوديًا يبدأ بـ 05.");
  if (/sms|hook|provider|unexpected_failure|500|502|503|504|fetch|network/.test(m) || (raw?.status ?? 0) >= 500) {
    return new OtpError("unavailable", "خدمة الرسائل غير متاحة الآن. حاول بعد قليل أو ادخل بالرمز السري.");
  }
  return new OtpError("unknown", "تعذّر إكمال الطلب. حاول مرة ثانية.");
}

/** هل فُتحت هذه الجلسة برمز رسالة؟ (amr داخل رمز الجلسة، والخادم يتحقق منه مرة ثانية) */
export function openedBySms(token: string): boolean {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const amr = JSON.parse(atob(part)).amr;
    return Array.isArray(amr) && amr.some((m) => m?.method === "otp");
  } catch {
    return false;
  }
}

/** الرقم مربوط بحساب آخر في Supabase (حساب رسالة مكرر فارغ غالباً) */
export function isAlreadyRegistered(raw: { message?: string; code?: string } | null | undefined): boolean {
  return /already|registered|exists/i.test(`${raw?.code ?? ""} ${raw?.message ?? ""}`);
}

/** سجل الإرسال والمحاولات لكل رقم على هذا الجهاز */
export interface OtpLedger {
  sends: number[];
  wrong: number;
  lockedUntil: number;
}

export interface KeyValue {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

const key = (phone: string) => `qatta:otp:${phone}`;

export function readLedger(store: KeyValue | null, phone: string): OtpLedger {
  try {
    const raw = store?.getItem(key(phone));
    const v = raw ? JSON.parse(raw) : null;
    if (v && Array.isArray(v.sends)) return { sends: v.sends.filter((x: unknown) => typeof x === "number"), wrong: Number(v.wrong) || 0, lockedUntil: Number(v.lockedUntil) || 0 };
  } catch {
    /* تالف: نبدأ من جديد */
  }
  return { sends: [], wrong: 0, lockedUntil: 0 };
}

function writeLedger(store: KeyValue | null, phone: string, l: OtpLedger) {
  try {
    store?.setItem(key(phone), JSON.stringify(l));
  } catch {
    /* التخزين ممنوع */
  }
}

/** كم ثانية حتى يُسمح بالإرسال؟ 0 = مسموح الآن */
export function sendWait(l: OtpLedger, now = Date.now()): number {
  if (l.lockedUntil > now) return Math.ceil((l.lockedUntil - now) / 1000);
  const recent = l.sends.filter((t) => now - t < 3600_000);
  const last = recent.length ? Math.max(...recent) : 0;
  if (last && now - last < RESEND_SECONDS * 1000) return Math.ceil((RESEND_SECONDS * 1000 - (now - last)) / 1000);
  if (recent.length >= MAX_SENDS_PER_HOUR) return Math.ceil((Math.min(...recent) + 3600_000 - now) / 1000);
  return 0;
}

export function noteSend(store: KeyValue | null, phone: string, now = Date.now()): OtpLedger {
  const l = readLedger(store, phone);
  const next = { ...l, sends: [...l.sends.filter((t) => now - t < 3600_000), now] };
  writeLedger(store, phone, next);
  return next;
}

/** رمز خاطئ: بعد MAX_WRONG_CODES يُقفل الرقم LOCK_MINUTES دقائق */
export function noteWrong(store: KeyValue | null, phone: string, now = Date.now()): OtpLedger {
  const l = readLedger(store, phone);
  const wrong = l.wrong + 1;
  const next = wrong >= MAX_WRONG_CODES ? { ...l, wrong: 0, lockedUntil: now + LOCK_MINUTES * 60_000 } : { ...l, wrong };
  writeLedger(store, phone, next);
  return next;
}

export function noteSuccess(store: KeyValue | null, phone: string): void {
  const l = readLedger(store, phone);
  writeLedger(store, phone, { ...l, wrong: 0, lockedUntil: 0 });
}

/** «1:05» */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** الرمز: أرقام فقط (يقبل العربية) وبطول 6 */
export function cleanCode(input: string): string {
  const map: Record<string, string> = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };
  return input.replace(/[٠-٩]/g, (d) => map[d]).replace(/\D/g, "").slice(0, OTP_LENGTH);
}
