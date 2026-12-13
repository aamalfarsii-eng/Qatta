// اختيار المشاركين من جهات اتصال الجوال، ودعوتهم بواتساب أو رسالة نصية.
// الاختيار يستخدم Contact Picker API (كروم على أندرويد). الإرسال دائماً من جوال المستخدم نفسه.

import { DEFAULT_COUNTRY_CODE, isValidPhone, normalizePhone } from "./phone.ts";

export interface PickedContact {
  name: string;
  /** أول رقم صالح بصيغة E.164، أو null إذا ما فيه رقم صالح */
  phoneNormalized: string | null;
}

interface RawContact {
  name?: unknown;
  tel?: unknown;
}

/** المتصفح يرجع مصفوفات، وأحياناً فيها قيم فاضية أو null */
function strings(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : v == null ? [] : [v];
  return arr.map((x) => (x == null ? "" : String(x).trim())).filter(Boolean);
}

interface ContactsNavigator {
  contacts?: { select: (props: string[], opts?: { multiple?: boolean }) => Promise<RawContact[]> };
}

/** هل الجهاز يدعم اختيار جهات الاتصال؟ */
export function contactsSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  return "contacts" in navigator && "ContactsManager" in window;
}

/** يحوّل نتيجة المتصفح إلى قائمة مرتبة: أول رقم صالح لكل جهة، بدون تكرار الأرقام */
export function toPickedContacts(raw: RawContact[], cc: string = DEFAULT_COUNTRY_CODE): PickedContact[] {
  const seen = new Set<string>();
  const out: PickedContact[] = [];
  for (const c of raw) {
    if (!c || typeof c !== "object") continue;
    const name = strings(c.name)[0] ?? "";
    let phone: string | null = null;
    for (const t of strings(c.tel)) {
      const n = normalizePhone(t, cc);
      if (isValidPhone(n)) {
        phone = n;
        break;
      }
    }
    if (!name && !phone) continue;
    if (phone) {
      if (seen.has(phone)) continue;
      seen.add(phone);
    }
    out.push({ name, phoneNormalized: phone });
  }
  return out;
}

export interface PickResult {
  contacts: PickedContact[];
  /** عدد اللي اختارهم المستخدم في القائمة (0 = ألغى) */
  chosen: number;
  /** سبب الفشل إن صار */
  error?: string;
}

/** يفتح قائمة الجهات ويرجع اللي اختاره المستخدم */
export async function pickContacts(): Promise<PickResult> {
  if (!contactsSupported()) return { contacts: [], chosen: 0, error: "unsupported" };
  const nav = navigator as unknown as ContactsNavigator;
  try {
    const raw = await nav.contacts!.select(["name", "tel"], { multiple: true });
    const list = Array.isArray(raw) ? raw : [];
    return { contacts: toPickedContacts(list), chosen: list.length };
  } catch (e) {
    return { contacts: [], chosen: 0, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
  }
}

/** القائمة رجعت بدون أحد: غالباً انضغط الرجوع بدل «تم» */
export const EMPTY_PICK = "ما وصلتني أي أسماء. في قائمة الجهات اضغط على كل اسم لين تطلع علامة ✓ مكان الحرف، وبعدها اضغط Done (تم) فوق.";
/** القائمة ما رجّعت شي للصفحة بعد ما رجعت لها */
export const STUCK_PICK = "القائمة ما رجّعت الأسماء للصفحة. جرّب مرة ثانية، أو اكتبهم بـ«أضف مشاركين».";

/** رسالة للمستخدم إذا ما انضاف أحد */
export function pickProblem(r: PickResult): string | null {
  if (r.error) return `ما قدرت أقرأ الجهات (${r.error})`;
  if (r.chosen > 0 && r.contacts.length === 0) return "اللي اخترتهم ما فيهم اسم ولا رقم";
  if (r.chosen === 0) return EMPTY_PICK;
  return null;
}

/** نص الدعوة، بصوت المرسل نفسه */
export function inviteText(opts: { name: string; eventName: string; url: string }): string {
  const hi = opts.name.trim() ? `هلا ${opts.name.trim()}` : "هلا";
  return `${hi}، ضفتك في «${opts.eventName}» على حسبة عشان نقسم المصاريف. سجّل برقمك هذا وتلقاه عندك:\n${opts.url}`;
}

/** رابط واتساب لرقم محدد مع نص جاهز */
export function whatsappTo(phoneNormalized: string, text: string): string {
  return `https://wa.me/${phoneNormalized.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

/** رابط رسالة نصية. آيفون يستخدم & وغيره ? قبل body */
export function smsTo(phoneNormalized: string, text: string, ios = false): string {
  return `sms:${phoneNormalized}${ios ? "&" : "?"}body=${encodeURIComponent(text)}`;
}

export function isIOS(): boolean {
  return typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
}
