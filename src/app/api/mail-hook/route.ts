import { createClient } from "@supabase/supabase-js";
import { codeMail, keyShape, mailConfig, OLD_FROM, replyMail, type MailConfig, type MailPurpose } from "@/lib/mail";
import { cleanEnvValue, siteUrl } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resend(cfg: MailConfig, body: unknown): Promise<{ ok: boolean; status: number; why: string }> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const data = (await res.json().catch(() => null)) as { name?: string; message?: string } | null;
  // نص الخطأ للسجل، بلا أي عنوان بريد
  return { ok: res.ok, status: res.status, why: `${data?.name ?? ""}: ${(data?.message ?? "").replace(/\S+@\S+/g, "[email]").slice(0, 160)}` };
}

/** يرسل من عنوان حسبة، ولو رفض Resend نطاقه (403) يعيد من العنوان القديم */
async function send(cfg: MailConfig, mail: Record<string, unknown>) {
  const first = await resend(cfg, { from: `حسبة <${cfg.from}>`, ...mail });
  if (first.status !== 403 || cfg.from === OLD_FROM) return first;
  console.error("mail-hook sender refused, using the old one", first.why);
  return resend(cfg, { from: `حسبة <${OLD_FROM}>`, ...mail });
}

let checked: { ready: boolean; at: number } | null = null;

/** هل المفتاح مضبوط ويقبله Resend؟ طلب ناقص لا يرسل شيئًا: المفتاح السليم يُرد عليه بنقص الحقول. الواجهة لا تعرض الاستعادة قبل ذلك */
export async function GET() {
  const cfg = mailConfig(process.env);
  if (!cfg) return Response.json({ ready: false });
  if (!checked || Date.now() - checked.at > (checked.ready ? 600_000 : 60_000)) {
    try {
      const r = await resend(cfg, {});
      const ready = r.status === 429 || ((r.status === 422 || r.status === 400) && !/api.?key/i.test(r.why));
      if (!ready) console.error("mail-hook check", r.status, r.why, keyShape(process.env.RESEND_API_KEY));
      checked = { ready, at: Date.now() };
    } catch {
      checked = { ready: false, at: Date.now() };
    }
  }
  return Response.json({ ready: checked.ready });
}

/** تستدعيه قاعدة البيانات عند إنشاء رمز، أو عند رد الأدمن على ملاحظة. عنوان المستلم يُقرأ من القاعدة بالسرّ، ولا يأتي في الطلب */
export async function POST(req: Request) {
  const fail = (status: number) => Response.json({ error: status }, { status });
  const secret = req.headers.get("x-push-secret") ?? "";
  if (!/^[0-9a-f]{64}$/.test(secret)) return fail(401);
  const cfg = mailConfig(process.env);
  if (!cfg) return fail(503);
  try {
    const { id, code, feedback } = JSON.parse((await req.text()).slice(0, 500));
    const isReply = typeof feedback === "string" && /^[0-9a-f-]{36}$/i.test(feedback);
    if (!isReply && (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id) || typeof code !== "string" || !/^\d{6}$/.test(code))) return fail(400);
    const db = createClient(cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL), cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), { auth: { persistSession: false, autoRefreshToken: false } });
    if (isReply) {
      const { data: job, error } = await db.rpc("feedback_mail_job", { s: secret, n: feedback });
      if (error) return fail(error.code === "42501" ? 403 : 503);
      if (!job) return Response.json({ sent: 0 });
      const { to, body, reply } = job as { to: string; body: string; reply: string };
      const sent = await send(cfg, { to: [to], ...replyMail(body, reply, siteUrl()) }).catch((e: Error) => ({ ok: false, status: 0, why: e.name }));
      await db.rpc("feedback_mail_done", { s: secret, n: feedback, ok: sent.ok });
      if (sent.ok) return Response.json({ sent: 1 });
      console.error("mail-hook reply", sent.status, sent.why, keyShape(process.env.RESEND_API_KEY));
      return fail(502);
    }
    const { data: job, error } = await db.rpc("mail_job", { s: secret, n: id });
    if (error) return fail(error.code === "42501" ? 403 : 503);
    if (!job) return Response.json({ sent: 0 });
    const { to, purpose } = job as { to: string; purpose: MailPurpose };
    const sent = await send(cfg, { to: [to], ...codeMail(code, purpose) });
    if (!sent.ok) {
      // السبب فقط في السجل، دون عنوان المستلم أو الرمز
      console.error("mail-hook send", sent.status, sent.why, keyShape(process.env.RESEND_API_KEY));
      return fail(502);
    }
    return Response.json({ sent: 1 });
  } catch (e) {
    if (e instanceof SyntaxError) return fail(400);
    console.error("mail-hook", (e as Error).name);
    return fail(503);
  }
}
