// إشعارات الجهاز: نص الإشعار (يُستخدم في الخادم) واشتراك المتصفح (في الواجهة)
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUILD } from "./appVersion.ts";
import { disableNativePush, enableNativePush, nativePush, nativePushEndpoint, nativePushState, syncNativePush, waitNativePush } from "./nativePush.ts";

export interface PushJob { title: string; body: string; kind: string; event_id: string | null }
const EN_KIND: Record<string, string> = {
  message: "New message", dm: "Private message", mention: "You were mentioned", announcement: "Announcement", comment: "New comment",
  suggestion: "New suggestion", suggestion_status: "Suggestion update", feedback_status: "Feedback update", join: "Someone needs your approval", remind: "Who still owes", points: "Points added",
};

/** ما يفتحه الضغط: المحادثة أو الاقتراحات داخل الحدث، كما يفعل جرس التنبيهات */
type TalkView = "chat" | "ideas" | "dm" | "people" | "remind";
const TALK: Record<string, TalkView> = {
  message: "chat", mention: "chat", announcement: "chat", comment: "chat", dm: "dm", suggestion: "ideas", suggestion_status: "ideas", join: "people", remind: "remind",
};
export function pushTarget(url: string): { event: string; talk?: TalkView } | null {
  const q = new URL(url, "https://x.invalid").searchParams;
  const event = q.get("event"), talk = q.get("talk");
  if (!event) return null;
  return talk === "chat" || talk === "ideas" || talk === "dm" || talk === "people" || talk === "remind" ? { event, talk } : { event };
}

/** إشعار الرد على ملاحظة: يفتح ملاحظات المستخدم والردود عليها */
export const opensFeedback = (url: string) => new URL(url, "https://x.invalid").searchParams.get("open") === "feedback";

/** خوادم إشعارات المتصفحات المعروفة فقط: العنوان يأتي من جهاز المستخدم، فلا نرسل طلبًا لأي مكان آخر */
const PUSH_HOSTS = [".googleapis.com", ".google.com", ".push.apple.com", ".notify.windows.com", ".mozilla.com"];
export function pushEndpointOk(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && PUSH_HOSTS.some((h) => u.hostname.endsWith(h));
  } catch { return false; }
}

/** نص الإشعار: عنوان التنبيه كما كتبته قاعدة البيانات، وللجهاز الإنجليزي عنوان عام حسب النوع ثم النص العربي */
export function pushMessage(job: PushJob, lang: string) {
  const title = (lang === "en" ? EN_KIND[job.kind] ?? "Hisba" : job.title || "حسبة").slice(0, 120);
  const body = (lang === "en" ? [job.title, job.body].filter(Boolean).join(" · ") : job.body).slice(0, 240);
  const talk = TALK[job.kind];
  return { title, body, url: job.event_id ? `/?event=${job.event_id}${talk ? "&talk=" + talk : ""}` : job.kind === "feedback_status" ? "/?open=feedback" : job.kind === "points" ? "/?open=points" : "/", tag: job.event_id ?? job.kind };
}

/** مفتاح VAPID العام بصيغة base64url إلى بايتات */
export function vapidKeyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const s = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(s);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export const pushPublicKey = () => (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "").trim().replace(/^["']|["']$/g, "");

export type PushState = "unsupported" | "unconfigured" | "denied" | "off" | "on";

export async function pushState(): Promise<PushState> {
  if (typeof window !== "undefined" && nativePush()) return nativePushState();
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (!pushPublicKey()) return "unconfigured";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "on" : "off";
}

/** الحساب الذي فعّل الإشعارات على هذا الجهاز */
export const PUSH_USER_KEY = "qatta:push-user";
/** من خرج من حسابه وهي مفعّلة: ترجع وحدها إذا دخل بنفس الحساب */
export const PUSH_RETURN_KEY = "qatta:push-return";
const remember = (user: string | null) => { try { if (user) localStorage.setItem(PUSH_USER_KEY, user); else localStorage.removeItem(PUSH_USER_KEY); } catch { /* التخزين ممنوع */ } };

const sameKey = (sub: PushSubscription) => {
  const have = sub.options?.applicationServerKey;
  if (!have) return true;
  const a = new Uint8Array(have), b = vapidKeyBytes(pushPublicKey());
  return a.length === b.length && a.every((x, i) => x === b[i]);
};
const subscribe = (reg: ServiceWorkerRegistration) => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(pushPublicKey()) });
const save = async (db: SupabaseClient, sub: PushSubscription, lang: string) => {
  const j = sub.toJSON();
  return (await db.from("push_subscriptions").upsert(
    { endpoint: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth, lang: lang === "en" ? "en" : "ar" },
    { onConflict: "endpoint" },
  )).error;
};

/** يضمن اشتراكًا صالحًا بالمفتاح الحالي ومحفوظًا لهذا الحساب */
async function ensure(db: SupabaseClient, reg: ServiceWorkerRegistration, lang: string) {
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub)) { await sub.unsubscribe().catch(() => {}); sub = null; }
  sub ??= await subscribe(reg);
  let error = await save(db, sub, lang);
  if (error?.code === "42501") {
    // الاشتراك القديم لحساب آخر على نفس الجهاز: اشتراك جديد بعنوان جديد
    await sub.unsubscribe().catch(() => {});
    sub = await subscribe(reg);
    error = await save(db, sub, lang);
  }
  return { sub, error };
}

/** يطلب الإذن ويشترك ويحفظ الجهاز في الحساب */
export async function enablePush(db: SupabaseClient, lang: string): Promise<PushState> {
  if (nativePush()) return enableNativePush(db, lang);
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "denied" : "off";
  if (!(await navigator.serviceWorker.getRegistration())) await navigator.serviceWorker.register("/sw.js");
  const { sub, error } = await ensure(db, await navigator.serviceWorker.ready, lang);
  if (error) { await sub.unsubscribe().catch(() => {}); throw error; }
  const { data } = await db.auth.getSession();
  remember(data.session?.user.id ?? null);
  return "on";
}

/**
 * عند كل فتح: المتصفح قد يجدد الاشتراك أو يسقطه، والخادم قد يحذفه، فتتوقف الإشعارات والواجهة تقول «مفعّلة».
 * نعيد حفظه لصاحبه بصمت. وإن كان لحساب سابق على الجهاز نلغيه، حتى لا تصل رسائله لغيره.
 */
export async function syncPush(db: SupabaseClient, user: string, lang: string): Promise<void> {
  if (nativePush()) return syncNativePush(db, lang);
  const state = await pushState();
  if (state !== "on" && state !== "off") return;
  if (Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return;
  let owner: string | null = null;
  try { owner = localStorage.getItem(PUSH_USER_KEY); } catch { /* التخزين ممنوع */ }
  if (owner === user) { await ensure(db, reg, lang); return; }
  const sub = await reg.pushManager.getSubscription();
  if (!sub) {
    if (owner) remember(null);
    let back: string | null = null;
    try { back = localStorage.getItem(PUSH_RETURN_KEY); localStorage.removeItem(PUSH_RETURN_KEY); } catch { /* التخزين ممنوع */ }
    if (back === user && !(await ensure(db, reg, lang)).error) remember(user);
    return;
  }
  if (!owner) {
    // مشترك من قبل حفظ صاحب الاشتراك على الجهاز
    const error = await save(db, sub, lang);
    if (!error) return remember(user);
    if (error.code !== "42501") return;
  }
  await sub.unsubscribe().catch(() => {});
  remember(null);
}

/** عامل الخدمة القديم لا يخبر الصفحة بوصول الإشعار، فننتظر الجديد قبل التجربة */
async function freshWorker(reg: ServiceWorkerRegistration) {
  await Promise.race([reg.update(), new Promise((r) => setTimeout(r, 4000))]).catch(() => {});
  const next = reg.installing ?? reg.waiting;
  if (!next) return;
  await new Promise<void>((done) => {
    const check = () => { if (next.state === "activated" || next.state === "redundant") done(); };
    next.addEventListener("statechange", check);
    check();
    setTimeout(done, 5000);
  });
}

export interface PushDevice { permission: string; installed: boolean | null; standalone: boolean; browser: string; os: string; build: string }

/**
 * ما يعرفه المتصفح عن عرض الإشعارات على هذا الجهاز، دون أي بيانات شخصية.
 * إن كانت حسبة مثبتة، يسلّم كروم الإشعار للتطبيق المثبت، وإذا كانت إشعارات التطبيق مقفلة اختفى دون أي خطأ.
 */
export async function pushDevice(): Promise<PushDevice> {
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]>; userAgentData?: { getHighEntropyValues(k: string[]): Promise<{ platform?: string; platformVersion?: string }> } };
  const apps = nav.getInstalledRelatedApps ? await nav.getInstalledRelatedApps().catch(() => null) : null;
  const os = await nav.userAgentData?.getHighEntropyValues(["platformVersion"]).catch(() => null);
  return {
    permission: typeof Notification === "undefined" ? (nativePush() ? "native" : "none") : Notification.permission,
    installed: apps ? apps.length > 0 : null,
    standalone: matchMedia("(display-mode: standalone)").matches,
    browser: navigator.userAgent.match(/(?:SamsungBrowser|EdgA?|Chrome|Firefox|Version)\/\d+/)?.[0] ?? "",
    os: os ? `${os.platform ?? ""}/${os.platformVersion ?? ""}` : "",
    build: BUILD,
  };
}

const word = (v: unknown) => String(v ?? "").replace(/[^\w/.:-]/g, "").slice(0, 24);
/** سطر الخطوة كما يُحفظ. الجواب يأتي من المتصفح، فلا يُحفظ منه إلا كلمات قصيرة */
export function stepLine(step: string, device: unknown): string {
  const d = (device && typeof device === "object" ? device : {}) as Record<string, unknown>;
  return [word(step), "perm=" + word(d.permission), "app=" + word(d.installed), "standalone=" + word(d.standalone), word(d.browser), word(d.os), "v=" + word(d.build)].join(" ");
}
/** آخر خطوات التجربة. هذه البيانات تُحمل مع جلسة الدخول، فنبقيها قصيرة */
export function pushTrail(old: unknown, what: string, at: Date): string[] {
  const kept = Array.isArray(old) ? old.filter((x): x is string => typeof x === "string") : [];
  return [...kept, at.toISOString().slice(0, 19) + " " + what].slice(-5).map((x) => x.slice(0, 200));
}

/** خطوة من التجربة: ما أكده الجهاز وحده، ثم جواب صاحبه عن الإشعار وعن المبسّط */
export type PushStep = "device:shown" | "device:blocked" | "device:lost" | "push:yes" | "push:no" | "plain:yes" | "plain:no";

/** يحفظ خطوة التجربة في حساب صاحبها، لنعرف السبب دون أن نسأله عن إعداداته. تعذّر الحفظ لا يوقف التجربة */
export async function reportPush(db: SupabaseClient, step: PushStep): Promise<PushDevice> {
  const device = await pushDevice();
  const token = (await db.auth.getSession()).data.session?.access_token;
  if (token) await fetch("/api/push-test", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ step, device }) }).catch(() => {});
  return device;
}

/** إشعار من الجهاز نفسه بلا صورة ولا تجميع: يفرّق بين مشكلة في شكل إشعارنا ومنع كامل للعرض */
export async function plainNotification(title: string, body: string): Promise<void> {
  await (await navigator.serviceWorker.getRegistration())?.showNotification(title, { body });
}

export type PushTest = "shown" | "blocked" | "lost" | "gone" | "wait";

/**
 * يرسل إشعارًا تجريبيًا لهذا الجهاز عبر الخادم، وينتظر عامل الخدمة ليؤكد وصوله.
 * إن قبله خادم الإشعارات ولم يصل («lost») نجدد اشتراك الجهاز، فالاشتراك القديم قد يبقى مقبولًا وهو لا يوصل.
 */
export async function testPush(db: SupabaseClient, headers: Record<string, string>, lang: string, patience = 20000): Promise<PushTest> {
  if (nativePush()) {
    // في التطبيق: الإشعار يوصل لـ Firebase، ولو التطبيق مفتوح نسمع وصوله
    const endpoint = nativePushEndpoint();
    const token = (await db.auth.getSession()).data.session?.access_token;
    if (!endpoint || !token) return "gone";
    const heard = waitNativePush(patience);
    const res = await fetch("/api/push-test", { method: "POST", headers: { ...headers, "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ endpoint }) });
    if (res.status === 410 || res.status === 404) return "gone";
    if (res.status === 429) return "wait";
    if (!res.ok) throw new Error("push test " + res.status);
    return (await heard) ? "shown" : "lost";
  }
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  const token = (await db.auth.getSession()).data.session?.access_token;
  if (!reg || !sub || !token) return "gone";
  await freshWorker(reg);
  let heard: (r: "shown" | "blocked") => void = () => {};
  const answer = new Promise<"shown" | "blocked">((r) => { heard = r; });
  const onMessage = (e: MessageEvent) => { if (e.data?.type === "qatta-push-test") heard(e.data.ok ? "shown" : "blocked"); };
  navigator.serviceWorker.addEventListener("message", onMessage);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const res = await fetch("/api/push-test", { method: "POST", headers: { ...headers, "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    if (res.status === 410 || res.status === 404) return "gone";
    if (res.status === 429) return "wait";
    if (!res.ok) throw new Error("push test " + res.status);
    const result = await Promise.race([answer, new Promise<"lost">((r) => { timer = setTimeout(() => r("lost"), patience); })]);
    if (result === "lost") {
      await db.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      await sub.unsubscribe().catch(() => {});
      const { error } = await ensure(db, reg, lang);
      if (error) throw error;
    }
    return result;
  } finally {
    clearTimeout(timer);
    navigator.serviceWorker.removeEventListener("message", onMessage);
  }
}

/** leaving: خروج من الحساب لا إيقاف للإشعارات، فنتذكر أنها كانت مفعّلة */
export async function disablePush(db: SupabaseClient, leaving = false): Promise<PushState> {
  if (nativePush()) return disableNativePush(db);
  remember(null);
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  try {
    const user = leaving && sub ? (await db.auth.getSession()).data.session?.user.id : null;
    if (user) localStorage.setItem(PUSH_RETURN_KEY, user); else localStorage.removeItem(PUSH_RETURN_KEY);
  } catch { /* التخزين ممنوع */ }
  if (sub) {
    await db.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe().catch(() => {});
  }
  return "off";
}
