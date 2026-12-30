import { createClient } from "@supabase/supabase-js";
import { reminderNotice } from "@/lib/reminders";
import { rowsToBundle } from "@/lib/storage";
import { cleanEnvValue } from "@/lib/supabase";

export const runtime = "nodejs";

/** تستدعيه قاعدة البيانات لحدث حلّ موعد تنبيهه الأسبوعي: يحسب من بقي عليه ويكتب التنبيه لصاحب الحدث وحده */
export async function POST(req: Request) {
  const fail = (status: number) => Response.json({ error: status }, { status });
  const s = req.headers.get("x-push-secret") ?? "";
  if (!/^[0-9a-f]{64}$/.test(s)) return fail(401);
  try {
    const { id } = JSON.parse((await req.text()).slice(0, 500));
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return fail(400);
    const db = createClient(cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL), cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: job, error } = await db.rpc("remind_job", { s, target: id });
    if (error) return fail(error.code === "42501" ? 403 : 503);
    if (!job) return Response.json({ told: false });
    const n = reminderNotice(rowsToBundle(job), typeof job.me === "string" ? job.me : null);
    const done = await db.rpc("remind_done", { s, target: id, heading: n?.title ?? null, detail: n?.body ?? null, stop: !!n?.stop });
    if (done.error) return fail(503);
    return Response.json({ told: done.data === true && !!n });
  } catch (e) {
    return fail(e instanceof SyntaxError ? 400 : 503);
  }
}
