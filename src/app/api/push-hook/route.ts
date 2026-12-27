import * as webpush from "web-push";
import { createClient } from "@supabase/supabase-js";
import { cleanEnvValue } from "@/lib/supabase";
import { pushEndpointOk, pushMessage } from "@/lib/push";
import { fcmToken } from "@/lib/nativePush";
import { sendFcm, serviceAccount } from "@/lib/fcmServer";

export const runtime = "nodejs";

/** يستدعيه مشغّل قاعدة البيانات عند كل تنبيه جديد؛ يرسل التنبيه لأجهزة صاحبه */
export async function POST(req: Request) {
  const fail = (status: number) => Response.json({ error: status }, { status });
  const secret = req.headers.get("x-push-secret") ?? "";
  if (!/^[0-9a-f]{64}$/.test(secret)) return fail(401);
  const pub = cleanEnvValue(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const priv = cleanEnvValue(process.env.VAPID_PRIVATE_KEY);
  const sa = serviceAccount(process.env.FIREBASE_SERVICE_ACCOUNT);
  if ((!pub || !priv) && !sa) return fail(503);
  try {
    const { id } = JSON.parse((await req.text()).slice(0, 500));
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return fail(400);
    const db = createClient(cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL), cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: job, error } = await db.rpc("push_job", { s: secret, n: id });
    if (error) return fail(error.code === "42501" ? 403 : 503);
    if (!job) return Response.json({ sent: 0 });
    if (pub && priv) webpush.setVapidDetails(cleanEnvValue(process.env.VAPID_SUBJECT) || "mailto:hello@allinlingo.com", pub, priv);
    const gone: string[] = [];
    let sent = 0;
    await Promise.all((job.subs as { endpoint: string; p256dh: string; auth: string; lang: string }[]).filter((s) => pushEndpointOk(s.endpoint)).map(async (s) => {
      const fcm = fcmToken(s.endpoint);
      if (fcm) {
        // جهاز في تطبيق حسبة: عبر Firebase
        if (!sa) return;
        const r = await sendFcm(sa, fcm, pushMessage(job, s.lang)).catch(() => "error" as const);
        if (r === "ok") sent++;
        else if (r === "gone") gone.push(s.endpoint);
        return;
      }
      if (!pub || !priv) return;
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(pushMessage(job, s.lang)), { TTL: 86400, urgency: "normal", timeout: 8000 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(s.endpoint);
      }
    }));
    if (gone.length) await db.rpc("push_forget", { s: secret, endpoints: gone });
    return Response.json({ sent, gone: gone.length });
  } catch (e) {
    return fail(e instanceof SyntaxError ? 400 : 503);
  }
}
