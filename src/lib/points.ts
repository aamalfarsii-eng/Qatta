// النقاط في الواجهة: الرصيد، والسعر قبل الاستخدام، وكم راح وكم باقي بعده.
// الأسعار والخصم من قاعدة البيانات. من لم تُفعّل له النقاط لا يرى شيئًا من هذا.
import { ask, tell } from "./dialog.ts";
import { t, type Lang } from "./i18n.ts";
import { getSupabase } from "./supabase.ts";

export type PointKind = "event" | "project" | "monthly" | "home" | "travel" | "insights" | "project-analysis" | "receipt" | "expense" | "booking" | "bill-question";
export type Points = { balance: number; prices: Partial<Record<PointKind, number>>; /** هدية لم يأخذها بعد، وكيف يأخذها */ gift?: { by: "phone" | "email"; points: number } | null };
export type PointsRow = { id: string; kind: string; delta: number; state: "held" | "done" | "returned"; note: string | null; created_at: string };

export const POINT_NAMES: Record<PointKind | "welcome" | "topup", string> = {
  event: "حدث جديد",
  project: "مشروع جديد",
  monthly: "مصروف مشترك جديد",
  home: "دفتر بيت جديد",
  travel: "خطة سفر ذكية",
  insights: "التحليل الذكي للحسابات",
  "project-analysis": "تحليل مشروع",
  receipt: "قراءة فاتورة",
  expense: "قراءة مصروف",
  booking: "قراءة حجز",
  "bill-question": "سؤال عن الفواتير",
  welcome: "هدية الترحيب",
  topup: "نقاط مضافة لك",
};

export function pointsText(n: number, lang?: Lang): string {
  const v = { n: n.toLocaleString("en-US") };
  if (n === 1) return t("نقطة وحدة", undefined, lang);
  if (n === 2) return t("نقطتين", undefined, lang);
  return n % 100 >= 3 && n % 100 <= 10 ? t("{n} نقاط", v, lang) : t("{n} نقطة", v, lang);
}
export const shortText = (need: number, have: number, lang?: Lang) =>
  have ? t("تحتاج {need} وعندك {have}.", { need: pointsText(need, lang), have: pointsText(have, lang) }, lang) : t("تحتاج {need} ورصيدك خلص.", { need: pointsText(need, lang) }, lang);

/** من أين تأتي النقاط لمن خلص رصيده: الهدية إن بقيت له، وإلا طلب زيادة. الشراء لم يبدأ */
export const refillText = (p: Points) =>
  p.gift
    ? t(p.gift.by === "phone" ? "أكد رقمك من حسابي ← الدخول برسالة SMS، وتوصلك {n} هدية." : "أكد بريدك من حسابي ← بريد الاستعادة، وتوصلك {n} هدية.", { n: pointsText(p.gift.points) })
    : t("اطلب زيادة من حسابي ← اقترح علينا.");

/** رسالة القاعدة عند نقص الرصيد: points_short:المطلوب:الموجود */
export function parseShort(message: string | undefined): { need: number; have: number } | null {
  const m = message?.match(/points_short:(\d+):(\d+)/);
  return m ? { need: Number(m[1]), have: Number(m[2]) } : null;
}

export const creationKind = (type: string): PointKind => (type === "project" || type === "monthly" ? type : "event");

let current: Points | null = null;
let owner: string | null = null;
const listeners = new Set<() => void>();
const set = (p: Points | null) => {
  current = p;
  listeners.forEach((l) => l());
};
const FLAG = "hasba.points";

/** null: النقاط غير مفعّلة لهذا الحساب. يرمي خطأ إذا ما وصل الرد */
export async function loadPoints(): Promise<Points | null> {
  const db = getSupabase();
  const uid = (await db?.auth.getSession())?.data.session?.user.id ?? null;
  if (uid !== owner) {
    owner = uid;
    set(null);
  }
  if (!db || !uid) return null;
  const { data, error } = await db.rpc("my_points").abortSignal(AbortSignal.timeout(8000));
  if (owner !== uid) return current;
  if (error && error.code !== "PGRST202") throw new Error(error.message);
  const d = data as { on?: boolean; balance?: number; prices?: Points["prices"]; gift?: "phone" | "email" | null; welcome?: number } | null;
  const next = !error && d?.on ? { balance: Number(d.balance ?? 0), prices: d.prices ?? {}, gift: d.gift && d.welcome ? { by: d.gift, points: d.welcome } : null } : null;
  try {
    if (next) localStorage.setItem(FLAG, uid);
    else localStorage.removeItem(FLAG);
  } catch { /* بلا تخزين */ }
  set(next);
  return next;
}
export const forgetPoints = () => {
  owner = null;
  set(null);
};

export const subscribePoints = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const currentPoints = () => current;

/**
 * قبل الاستخدام. false: لا تكمل (الرصيد ناقص أو اختار إلغاء). confirm: اسأله أولًا، للاستخدام الكبير.
 * "paid" سينخصم منه، و"free" النقاط غير مفعّلة له.
 */
export async function canSpend(kind: PointKind, confirm = false): Promise<"paid" | "free" | false> {
  let p: Points | null;
  try {
    p = await loadPoints();
  } catch {
    let mine = false;
    try {
      mine = !!owner && localStorage.getItem(FLAG) === owner;
    } catch { /* بلا تخزين */ }
    if (!mine) return "free"; // القاعدة تتحقق على كل حال
    await tell(t("ما قدرنا نتأكد من نقاطك. تحقق من الاتصال وجرّب مرة ثانية."));
    return false;
  }
  const cost = p?.prices[kind];
  if (!p || !cost) return "free";
  if (p.balance < cost) {
    await tell(shortText(cost, p.balance) + " " + refillText(p));
    return false;
  }
  if (confirm) {
    const left = p.balance - cost;
    const msg = t("هذا يأخذ {cost} من رصيدك، ويبقى لك {left}.", { cost: pointsText(cost), left: left ? pointsText(left) : t("صفر") });
    if (!(await ask(msg, { ok: t("موافق"), danger: false }))) return false;
  }
  return "paid";
}

const SPENT = "hasba-points-spent";
/** بعد الاستخدام: يحدّث الرصيد ويقول كم راح وكم باقي. idle: ما يُقال إذا ما انخصم شيء */
export async function tellSpent(idle?: string): Promise<void> {
  const before = current;
  if (!before) return;
  const now = await loadPoints().catch(() => null);
  if (!now) return;
  const gone = before.balance - now.balance;
  const text = gone > 0 ? t("راح {cost}، وباقي لك {left}.", { cost: pointsText(gone), left: now.balance ? pointsText(now.balance) : t("صفر") }) : idle;
  if (text) window.dispatchEvent(new CustomEvent(SPENT, { detail: text }));
}
/** بعد تأكيد الرقم أو البريد: يجلب الهدية ويخبره */
export async function claimGift(): Promise<void> {
  const before = current;
  const now = await loadPoints().catch(() => null);
  if (before && now && now.balance > before.balance)
    window.dispatchEvent(new CustomEvent(SPENT, { detail: t("وصلتك {n} هدية.", { n: pointsText(now.balance - before.balance) }) }));
}
export function onSpent(show: (text: string) => void): () => void {
  const f = (e: Event) => show((e as CustomEvent<string>).detail);
  window.addEventListener(SPENT, f);
  return () => window.removeEventListener(SPENT, f);
}
