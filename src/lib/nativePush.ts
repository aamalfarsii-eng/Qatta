// إشعارات التطبيق الأصلية (Firebase) داخل تطبيق حسبة على الجوال.
// داخل التطبيق لا تعمل إشعارات المتصفح، فنحفظ رمز الجهاز في نفس جدول الاشتراكات بعنوان خاص.
import type { SupabaseClient } from "@supabase/supabase-js";
import { nativePlugin } from "./native.ts";

/** بادئة عنوان الاشتراك لأجهزة التطبيق: الخادم يعرف منها أن الإرسال عبر Firebase */
export const FCM_PREFIX = "https://fcm.googleapis.com/hisba-native/";
/** الجدول يطلب مفتاحين للمتصفح؛ أجهزة التطبيق ما تحتاجهما */
const P256_PLACEHOLDER = "native-fcm-no-web-key";
const AUTH_PLACEHOLDER = "native-fcm";

export const fcmEndpoint = (token: string) => FCM_PREFIX + encodeURIComponent(token);
export const isFcmEndpoint = (endpoint: string) => endpoint.startsWith(FCM_PREFIX);
export function fcmToken(endpoint: string): string | null {
  if (!isFcmEndpoint(endpoint)) return null;
  try {
    const t = decodeURIComponent(endpoint.slice(FCM_PREFIX.length));
    return /^[\w:.-]{20,4096}$/.test(t) ? t : null;
  } catch {
    return null;
  }
}

interface PushPlugin {
  checkPermissions(): Promise<{ receive: string }>;
  requestPermissions(): Promise<{ receive: string }>;
  register(): Promise<void>;
  unregister(): Promise<void>;
  addListener(ev: "registration", cb: (t: { value: string }) => void): Promise<{ remove(): void }>;
  addListener(ev: "registrationError", cb: (e: unknown) => void): Promise<{ remove(): void }>;
  addListener(ev: "pushNotificationReceived", cb: (n: { data?: Record<string, string> }) => void): Promise<{ remove(): void }>;
  addListener(ev: "pushNotificationActionPerformed", cb: (a: { notification: { data?: Record<string, string> } }) => void): Promise<{ remove(): void }>;
}

const TOKEN_KEY = "hasba.fcmToken";
export const nativePush = () => nativePlugin<PushPlugin>("PushNotifications");
const stored = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
const keep = (t: string | null) => { try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* التخزين ممنوع */ } };

/** يسجّل الجهاز عند Firebase ويرجّع رمزه */
async function token(p: PushPlugin): Promise<string> {
  return new Promise((resolve, reject) => {
    const subs: Promise<{ remove(): void }>[] = [];
    const done = (fn: () => void) => { subs.forEach((s) => void s.then((x) => x.remove())); fn(); };
    subs.push(p.addListener("registration", (t) => done(() => resolve(t.value))));
    subs.push(p.addListener("registrationError", (e) => done(() => reject(e))));
    setTimeout(() => done(() => reject(new Error("fcm timeout"))), 15000);
    p.register().catch((e) => done(() => reject(e)));
  });
}

const save = async (db: SupabaseClient, t: string, lang: string) =>
  (await db.from("push_subscriptions").upsert(
    { endpoint: fcmEndpoint(t), p256dh: P256_PLACEHOLDER, auth: AUTH_PLACEHOLDER, lang: lang === "en" ? "en" : "ar" },
    { onConflict: "endpoint" },
  )).error;

export async function nativePushState(): Promise<"denied" | "off" | "on"> {
  const p = nativePush();
  if (!p) return "off";
  const { receive } = await p.checkPermissions();
  if (receive === "denied") return "denied";
  return receive === "granted" && stored() ? "on" : "off";
}

export async function enableNativePush(db: SupabaseClient, lang: string): Promise<"denied" | "off" | "on"> {
  const p = nativePush();
  if (!p) return "off";
  let { receive } = await p.checkPermissions();
  if (receive !== "granted") receive = (await p.requestPermissions()).receive;
  if (receive !== "granted") return receive === "denied" ? "denied" : "off";
  const t = await token(p);
  const error = await save(db, t, lang);
  if (error) throw error;
  keep(t);
  return "on";
}

/** عند كل فتح: Firebase قد يغيّر رمز الجهاز، فنحفظ الجديد لصاحبه */
export async function syncNativePush(db: SupabaseClient, lang: string): Promise<void> {
  const p = nativePush();
  const old = stored();
  if (!p || !old || (await p.checkPermissions()).receive !== "granted") return;
  const t = await token(p).catch(() => null);
  if (!t) return;
  if (t !== old) await db.from("push_subscriptions").delete().eq("endpoint", fcmEndpoint(old));
  if (!(await save(db, t, lang))) keep(t);
}

export async function disableNativePush(db: SupabaseClient): Promise<"off"> {
  const t = stored();
  keep(null);
  if (t) await db.from("push_subscriptions").delete().eq("endpoint", fcmEndpoint(t));
  await nativePush()?.unregister().catch(() => {});
  return "off";
}

export const nativePushEndpoint = () => { const t = stored(); return t ? fcmEndpoint(t) : null; };

/** الضغط على الإشعار يفتح الحدث أو المحادثة داخل التطبيق */
export function listenNativePushTaps(): void {
  const p = nativePush();
  if (!p) return;
  void p.addListener("pushNotificationActionPerformed", (a) => {
    const url = a.notification.data?.url;
    if (url && url.startsWith("/") && !url.startsWith("//")) window.location.assign(url);
  });
}

/** ينتظر وصول إشعار والتطبيق مفتوح (للتجربة) */
export function waitNativePush(ms: number): Promise<boolean> {
  const p = nativePush();
  if (!p) return Promise.resolve(false);
  return new Promise((resolve) => {
    let sub: Promise<{ remove(): void }> | null = null;
    const timer = setTimeout(() => { void sub?.then((s) => s.remove()); resolve(false); }, ms);
    sub = p.addListener("pushNotificationReceived", () => { clearTimeout(timer); void sub?.then((s) => s.remove()); resolve(true); });
  });
}
