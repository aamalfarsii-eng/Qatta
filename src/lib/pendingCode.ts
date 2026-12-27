// رمز أُرسل بالبريد ولم يُدخل بعد: صاحبه يخرج ليقرأه، وقد تُغلق الشاشة بالغلط أو يعيد الجوال تحميل الصفحة، فنرجع لنفس الخطوة.
// نحفظ البريد أو الرقم فقط، لا الرمز السري، ولهذه الصفحة المفتوحة وحدها.

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export type PendingKind = "email-add" | "email-reset";

/** نفس صلاحية الرمز في القاعدة */
export const CODE_LIFE_MS = 10 * 60_000;
const key = (kind: PendingKind) => "qatta:pending:" + kind;
const session = (): Store | null => { try { return typeof window === "undefined" ? null : window.sessionStorage; } catch { return null; } };

/** owner: صاحب الحساب، حتى لا يظهر بريده لمن يدخل بعده من نفس الصفحة */
export function savePending(kind: PendingKind, to: string, owner = "", store = session(), now = Date.now()) {
  try { store?.setItem(key(kind), JSON.stringify({ to, owner, until: now + CODE_LIFE_MS })); } catch { /* التخزين ممنوع */ }
}

export function readPending(kind: PendingKind, owner = "", store = session(), now = Date.now()): string | null {
  try {
    const p = JSON.parse(store?.getItem(key(kind)) ?? "null") as { to?: unknown; owner?: unknown; until?: unknown } | null;
    return p && typeof p.to === "string" && p.owner === owner && typeof p.until === "number" && p.until > now ? p.to : null;
  } catch { return null; }
}

export function dropPending(kind: PendingKind, store = session()) {
  try { store?.removeItem(key(kind)); } catch { /* التخزين ممنوع */ }
}
