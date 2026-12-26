// رسائل بريد الاستعادة: قراءة إعداد الإرسال ونص الرسالة. الإرسال نفسه في /api/mail-hook.

export interface MailConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

const clean = (v: string | undefined) => (v ?? "").trim().replace(/^["'`]+|["'`]+$/g, "");

/** إعداد الإرسال من الخادم، أو null قبل ضبطه (عندها لا تظهر الاستعادة بالبريد). RESEND_API_KEY وحده يكفي، وMAIL_* لأي خادم SMTP آخر */
export function mailConfig(env: Record<string, string | undefined>): MailConfig | null {
  const from = clean(env.MAIL_FROM) || "hello@allinlingo.com";
  const key = clean(env.RESEND_API_KEY);
  if (key) return { host: "smtp.resend.com", port: 465, secure: true, user: "resend", pass: key, from };
  const [host, user, pass] = [clean(env.MAIL_HOST), clean(env.MAIL_USER), clean(env.MAIL_PASS)];
  if (!host || !user || !pass) return null;
  const port = Number(clean(env.MAIL_PORT)) || 587;
  return { host, port, secure: port === 465, user, pass, from };
}

export type MailPurpose = "add" | "reset";

/** الرسالة بالعربية ثم الإنجليزية: لا نعرف لغة المستلم وقت الإرسال */
export function codeMail(code: string, purpose: MailPurpose): { subject: string; text: string; html: string } {
  const ar = purpose === "reset"
    ? ["رمز استعادة حسابك في حسبة:", "اكتبه في شاشة الدخول مع رمز سري جديد. ينتهي خلال 10 دقائق.", "إذا لم تطلبه فتجاهل الرسالة، ولا تعطِ الرمز لأحد."]
    : ["رمز تأكيد بريدك في حسبة:", "اكتبه في «حسابي» ← «بريد الاستعادة». ينتهي خلال 10 دقائق.", "إذا لم تطلبه فتجاهل الرسالة."];
  const en = purpose === "reset"
    ? ["Your Hasba recovery code:", "Enter it on the sign-in screen with a new PIN. It expires in 10 minutes.", "If you didn't ask for it, ignore this email. Never share the code."]
    : ["Your Hasba email confirmation code:", "Enter it in Account, Recovery email. It expires in 10 minutes.", "If you didn't ask for it, ignore this email."];
  const block = (l: string[], dir: string) =>
    `<div dir="${dir}" style="margin:0 0 28px"><p>${l[0]}</p><p dir="ltr" style="font-size:30px;font-weight:700;letter-spacing:6px;margin:12px 0">${code}</p><p>${l[1]}</p><p style="color:#5b6472">${l[2]}</p></div>`;
  return {
    subject: `${code} رمز حسبة · Hasba code`,
    text: [ar[0], code, ar[1], ar[2], "", en[0], code, en[1], en[2]].join("\n"),
    html: `<div style="font-family:Tahoma,Arial,sans-serif;font-size:16px;line-height:1.7;color:#14213d;max-width:480px;margin:auto;padding:16px">${block(ar, "rtl")}${block(en, "ltr")}</div>`,
  };
}
