import * as webpush from "web-push";
import { createClient } from "@supabase/supabase-js";
import { cleanEnvValue } from "@/lib/supabase";
import { LANG_HEADER } from "@/lib/i18n";
import { pushEndpointOk } from "@/lib/push";

export const runtime = "nodejs";
const recent = new Map<string, number>();

/** إشعار تجريبي يرسله صاحب الحساب لجهازه: يقرأ الاشتراك بصلاحية المستخدم نفسه، فلا يصل لجهاز غيره */
export async function POST(req: Request) {
  const fail = (status: number) => Response.json({ error: status }, { status });
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return fail(401);
  const pub = cleanEnvValue(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const priv = cleanEnvValue(process.env.VAPID_PRIVATE_KEY);
  if (!pub || !priv) return fail(503);
  try {
    const { endpoint, seen, way, device } = JSON.parse((await req.text()).slice(0, 1500));
    const report = typeof seen === "boolean";
    if (!report && (typeof endpoint !== "string" || !pushEndpointOk(endpoint))) return fail(400);
    const db = createClient(cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL), cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: "Bearer " + token } } });
    const user = (await db.auth.getUser(token)).data.user;
    if (!user) return fail(401);
    if (report) {
      // هل ظهر الإشعار؟ نوع المتصفح والإذن فقط، بلا هوية ولا عنوان جهاز
      const d = (device ?? {}) as Record<string, unknown>;
      const word = (v: unknown) => String(v ?? "").replace(/[^\w/.-]/g, "").slice(0, 40);
      console.warn("push-seen", `seen=${seen}`, `way=${word(way)}`, `permission=${word(d.permission)}`, `installed=${word(d.installed)}`, `standalone=${word(d.standalone)}`, `browser=${word(d.browser)}`);
      return Response.json({ ok: 1 }, { headers: { "Cache-Control": "no-store" } });
    }
    const now = Date.now();
    for (const [k, v] of recent) if (v <= now) recent.delete(k);
    if (recent.has(user.id)) return fail(429);
    recent.set(user.id, now + 10000);
    const { data: sub, error } = await db.from("push_subscriptions").select("endpoint,p256dh,auth").eq("user_id", user.id).eq("endpoint", endpoint).maybeSingle();
    if (error) return fail(503);
    if (!sub) return fail(404);
    webpush.setVapidDetails(cleanEnvValue(process.env.VAPID_SUBJECT) || "mailto:hello@allinlingo.com", pub, priv);
    const en = req.headers.get(LANG_HEADER) === "en";
    const message = { title: en ? "Hisba" : "حسبة", body: en ? "Notifications work on this device." : "الإشعارات تعمل على هذا الجهاز.", url: "/", tag: "test", always: true };
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(message), { TTL: 600, urgency: "high", timeout: 8000 });
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      console.error("push-test", code ?? (e as Error).name);
      return fail(code === 404 || code === 410 ? 410 : 502);
    }
    return Response.json({ sent: 1 }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return fail(e instanceof SyntaxError ? 400 : 503);
  }
}
