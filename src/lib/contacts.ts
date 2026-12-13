// اختيار المشاركين من جهات اتصال الجوال، ودعوتهم بواتساب أو رسالة نصية.
// الاختيار يستخدم Contact Picker API (كروم على أندرويد). الإرسال دائماً من جوال المستخدم نفسه.

import { DEFAULT_COUNTRY_CODE, isValidPhone, normalizePhone } from "./phone.ts";

export interface PickedContact {
  name: string;
  /** أول رقم صالح بصيغة E.164، أو null إذا ما فيه رقم صالح */
  phoneNormalized: string | null;
}

interface RawContact {
  name?: string[];
  tel?: string[];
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
    const name = (c.name ?? []).map((n) => n.trim()).find(Boolean) ?? "";
    let phone: string | null = null;
    for (const t of c.tel ?? []) {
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

/** يفتح قائمة الجهات. يعيد [] إذا ألغى المستخدم أو الجهاز ما يدعمها */
export async function pickContacts(): Promise<PickedContact[]> {
  if (!contactsSupported()) return [];
  const nav = navigator as unknown as ContactsNavigator;
  try {
    const raw = await nav.contacts!.select(["name", "tel"], { multiple: true });
    return toPickedContacts(raw ?? []);
  } catch {
    return [];
  }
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
