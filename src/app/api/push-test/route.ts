import * as webpush from "web-push";
import { createClient } from "@supabase/supabase-js";
import { cleanEnvValue } from "@/lib/supabase";
import { LANG_HEADER } from "@/lib/i18n";
import { pushEndpointOk, pushTrail, stepLine } from "@/lib/push";
import { fcmToken } from "@/lib/nativePush";
import { sendFcm, serviceAccount } from "@/lib/fcmServer";

export const runtime = "nodejs";
const recent = new Map<string, number>();

/** إشعار تجريبي يرسله صاحب الحساب لجهازه: يقرأ الاشتراك بصلاحية المستخدم نفسه، فلا يصل لجهاز غيره */
export async function POST(req: Request) {
  const fail = (status: number) => Response.json({ error: status }, { status });
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return fail(401);
  const pub = cleanEnvValue(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const priv = cleanEnvValue(process.env.VAPID_PRIVATE_KEY);
  const sa = serviceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
  if ((!pub || !priv) && !sa) return fail(503);
  try {
    const { endpoint, step, device } = JSON.parse((await req.text()).slice(0, 1500));
    const report = typeof step === "string";
    if (!report && (typeof endpoint !== "string" || !pushEndpointOk(endpoint))) return fail(400);
    const anon = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    const db = createClient(cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL), anon, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: "Bearer " + token } } });
    const user = (await db.auth.getUser(token)).data.user;
    if (!user) return fail(401);
    // آخر خطوات التجربة تبقى في حساب صاحبها نفسه وبصلاحيته: نوع المتصفح والإذن فقط، بلا عنوان الجهاز
    const keep = async (what: string) => {
      const res = await fetch(cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL) + "/auth/v1/user", {
        method: "PUT", signal: AbortSignal.timeout(5000),
        headers: { "Content-Type": "application/json", apikey: anon, Authorization: "Bearer " + token },
        body: JSON.stringify({ data: { push_test: pushTrail(user.user_metadata?.push_test, what, new Date()) } }),
      }).catch(() => null);
      if (!res?.ok) console.error("push-trail", res?.status ?? "network");
      return !!res?.ok;
    };
    if (report) {
      return (await keep(stepLine(step, device))) ? Response.json({ ok: 1 }, { headers: { "Cache-Control": "no-store" } }) : fail(503);
    }
    const now = Date.now();
    for (const [k, v] of recent) if (v <= now) recent.delete(k);
    if (recent.has(user.id)) return fail(429);
    recent.set(user.id, now + 10000);
    const { data: sub, error } = await db.from("push_subscriptions").select("endpoint,p256dh,auth").eq("user_id", user.id).eq("endpoint", endpoint).maybeSingle();
    if (error) return fail(503);
    if (!sub) return fail(404);
    const en = req.headers.get(LANG_HEADER) === "en";
    const message = { title: en ? "Hisba" : "حسبة", body: en ? "Notifications work on this device." : "الإشعارات تعمل على هذا الجهاز.", url: "/", tag: "test", always: true };
    const fcm = fcmToken(sub.endpoint);
    if (fcm) {
      if (!sa) return fail(503);
      const r = await sendFcm(sa, fcm, message, 600).catch(() => "error" as const);
      await keep("sent:fcm-" + r);
      if (r !== "ok") return fail(r === "gone" ? 410 : 502);
      return Response.json({ sent: 1 }, { headers: { "Cache-Control": "no-store" } });
    }
    if (!pub || !priv) return fail(503);
    webpush.setVapidDetails(cleanEnvValue(process.env.VAPID_SUBJECT) || "mailto:hello@allinlingo.com", pub, priv);
    try {
      const sent = await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(message), { TTL: 600, urgency: "high", timeout: 8000 });
      await keep("sent:" + sent.statusCode);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      console.error("push-test", code ?? (e as Error).name);
      await keep("sent:" + (code ?? "failed"));
      return fail(code === 404 || code === 410 ? 410 : 502);
    }
    return Response.json({ sent: 1 }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(e instanceof SyntaxError ? 400 : 503);
  }
}
