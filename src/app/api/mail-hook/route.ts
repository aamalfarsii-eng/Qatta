import nodemailer from "nodemailer";
import { createClient } from "@supabase/supabase-js";
import { codeMail, mailConfig, type MailPurpose } from "@/lib/mail";
import { cleanEnvValue } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** هل صندوق الإرسال مضبوط؟ الواجهة لا تعرض الاستعادة بالبريد قبله */
export function GET() {
  return Response.json({ ready: !!mailConfig(process.env) });
}

/** تستدعيه قاعدة البيانات عند إنشاء رمز. عنوان المستلم يُقرأ من القاعدة بالسرّ، ولا يأتي في الطلب */
export async function POST(req: Request) {
  const fail = (status: number) => Response.json({ error: status }, { status });
  const secret = req.headers.get("x-push-secret") ?? "";
  if (!/^[0-9a-f]{64}$/.test(secret)) return fail(401);
  const cfg = mailConfig(process.env);
  if (!cfg) return fail(503);
  try {
    const { id, code } = JSON.parse((await req.text()).slice(0, 500));
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id) || typeof code !== "string" || !/^\d{6}$/.test(code)) return fail(400);
    const db = createClient(cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL), cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: job, error } = await db.rpc("mail_job", { s: secret, n: id });
    if (error) return fail(error.code === "42501" ? 403 : 503);
    if (!job) return Response.json({ sent: 0 });
    const { to, purpose } = job as { to: string; purpose: MailPurpose };
    const mailer = nodemailer.createTransport({ host: cfg.host, port: cfg.port, secure: cfg.secure, requireTLS: !cfg.secure, auth: { user: cfg.user, pass: cfg.pass }, connectionTimeout: 8000, socketTimeout: 10000 });
    await mailer.sendMail({ from: { name: "حسبة", address: cfg.from }, to: { name: "", address: to }, ...codeMail(code, purpose) });
    return Response.json({ sent: 1 });
  } catch (e) {
    if (e instanceof SyntaxError) return fail(400);
    // السبب فقط في السجل، دون عنوان المستلم أو الرمز
    console.error("mail-hook", (e as { code?: string }).code ?? "error");
    return fail(503);
  }
}
