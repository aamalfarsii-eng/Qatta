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
  /** القائمة رجعت فاضية فوراً والصفحة مخفية: خلل كروم على أندرويد 17 (يصلحه كروم 159) */
  early?: boolean;
}

/** يفتح قائمة الجهات ويرجع اللي اختاره المستخدم */
export async function pickContacts(): Promise<PickResult> {
  if (!contactsSupported()) return { contacts: [], chosen: 0, error: "unsupported" };
  const nav = navigator as unknown as ContactsNavigator;
  const t0 = Date.now();
  try {
    const raw = await nav.contacts!.select(["name", "tel"], { multiple: true });
    const list = Array.isArray(raw) ? raw : [];
    // كروم على أندرويد 17 يلغي الطلب أول ما تختفي الصفحة خلف قائمة الجهات، فيرجع [] قبل ما تختار
    const ms = Date.now() - t0;
    const early = list.length === 0 && (ms < 1500 || (ms < 4000 && document.visibilityState === "hidden"));
    return { contacts: toPickedContacts(list), chosen: list.length, early };
  } catch (e) {
    return { contacts: [], chosen: 0, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
  }
}

/** القائمة رجعت بدون أحد: غالباً انضغط الرجوع بدل «تم» */
export const EMPTY_PICK = "ما وصلتني أي أسماء. في قائمة الجهات اضغط على كل اسم لين تطلع علامة ✓ مكان الحرف، وبعدها اضغط Done (تم) فوق.";
/** خلل معروف في كروم على أندرويد 17، انصلح في كروم 159 */
export const CHROME_BUG =
  "كروم في جوالك فيه خلل معروف يرجّع قائمة الجهات فاضية. حدّث Chrome من المتجر وجرّب مرة ثانية، أو انسخ الاسم والرقم من الجهات والصقهم في خانة الاسم تحت.";

/** رقم إصدار كروم من المتصفح، أو null */
export function chromeMajor(ua: string = typeof navigator === "undefined" ? "" : navigator.userAgent): number | null {
  const m = /Chrome\/(\d+)/.exec(ua);
  return m ? Number(m[1]) : null;
}

/** القائمة ما رجّعت شي للصفحة بعد ما رجعت لها */
export const STUCK_PICK = "القائمة ما رجّعت الأسماء للصفحة. جرّب مرة ثانية، أو اكتبهم بـ«أضف مشاركين».";

/** رسالة للمستخدم إذا ما انضاف أحد */
export function pickProblem(r: PickResult): string | null {
  if (r.error) return `ما قدرت أقرأ الجهات (${r.error})`;
  if (r.chosen > 0 && r.contacts.length === 0) return "اللي اخترتهم ما فيهم اسم ولا رقم";
  if (r.chosen === 0) return r.early ? CHROME_BUG : EMPTY_PICK;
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

const PHONE_RE = /(\+?[\d\u0660-\u0669\u06F0-\u06F9][\d\u0660-\u0669\u06F0-\u06F9\s\-().]{7,}[\d\u0660-\u0669\u06F0-\u06F9])/;

/**
 * يقرأ أسماء وأرقام ملصوقة: «خالد 0551234567» في سطر، أو الاسم في سطر ورقمه في اللي بعده.
 * يرجع [] إذا ما فيه أي رقم صالح، عشان يبقى اللصق العادي يشتغل.
 */
export function parsePastedPeople(text: string, cc: string = DEFAULT_COUNTRY_CODE): PickedContact[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out: PickedContact[] = [];
  const seen = new Set<string>();
  let pendingName = "";
  for (const line of lines) {
    const m = PHONE_RE.exec(line);
    const n = m ? normalizePhone(m[1], cc) : null;
    if (!m || !isValidPhone(n)) {
      // سطر فيه اسم بس: نحفظه لرقم السطر اللي بعده
      pendingName = line.replace(/^(name|الاسم)\s*[:：]\s*/i, "").replace(/[:：,،\-–]+$/, "").trim();
      continue;
    }
    const rest = line.replace(m[1], " ").replace(/^(tel|phone|mobile|جوال|رقم)\s*[:：]\s*/i, "").replace(/[:：,،\-–|]+/g, " ").replace(/\s+/g, " ").trim();
    const name = rest || pendingName;
    pendingName = "";
    if (seen.has(n!)) continue;
    seen.add(n!);
    out.push({ name, phoneNormalized: n });
  }
  return out;
}
