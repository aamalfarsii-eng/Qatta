// إشعارات الجهاز: نص الإشعار (يُستخدم في الخادم) واشتراك المتصفح (في الواجهة)
import type { SupabaseClient } from "@supabase/supabase-js";

export interface PushJob { title: string; body: string; kind: string; event_id: string | null }
const EN_KIND: Record<string, string> = {
  message: "New message", dm: "Private message", mention: "You were mentioned", announcement: "Announcement", comment: "New comment",
  suggestion: "New suggestion", suggestion_status: "Suggestion update", feedback_status: "Feedback update",
};

/** نص الإشعار: عنوان التنبيه كما كتبته قاعدة البيانات، وللجهاز الإنجليزي عنوان عام حسب النوع ثم النص العربي */
export function pushMessage(job: PushJob, lang: string) {
  const title = (lang === "en" ? EN_KIND[job.kind] ?? "Hisba" : job.title || "حسبة").slice(0, 120);
  const body = (lang === "en" ? [job.title, job.body].filter(Boolean).join(" · ") : job.body).slice(0, 240);
  return { title, body, url: job.event_id ? `/?event=${job.event_id}` : "/", tag: job.event_id ?? job.kind };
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
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (!pushPublicKey()) return "unconfigured";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "on" : "off";
}

/** يطلب الإذن ويشترك ويحفظ الجهاز في الحساب */
export async function enablePush(db: SupabaseClient, lang: string): Promise<PushState> {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "denied" : "off";
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
  await navigator.serviceWorker.ready;
  const subscribe = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(pushPublicKey()) });
  const save = (sub: PushSubscription) => {
    const j = sub.toJSON();
    return db.from("push_subscriptions").upsert(
      { endpoint: sub.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth, lang: lang === "en" ? "en" : "ar" },
      { onConflict: "endpoint" },
    );
  };
  let sub = (await reg.pushManager.getSubscription()) ?? (await subscribe());
  let { error } = await save(sub);
  if (error) {
    // الاشتراك القديم لحساب آخر على نفس الجهاز: اشتراك جديد بعنوان جديد
    await sub.unsubscribe().catch(() => {});
    sub = await subscribe();
    ({ error } = await save(sub));
  }
  if (error) { await sub.unsubscribe().catch(() => {}); throw error; }
  return "on";
}

export async function disablePush(db: SupabaseClient): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await db.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe().catch(() => {});
  }
  return "off";
}
