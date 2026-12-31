// رسائل بريد الاستعادة عبر Resend: قراءة المفتاح ونص الرسالة. الإرسال نفسه في /api/mail-hook.

export interface MailConfig {
  key: string;
  from: string;
}

/** المرسل القديم: احتياط لو رفض Resend النطاق الجديد، حتى لا يتوقف رمز الاستعادة */
export const OLD_FROM = "hello@allinlingo.com";

/** إعداد الإرسال من الخادم، أو null قبل ضبطه. يُستخرج المفتاح ولو لُصق معه اسم المتغير أو مسافات أو علامات */
export function mailConfig(env: Record<string, string | undefined>): MailConfig | null {
  // شكل مفاتيح Resend المعروف أولًا، فيسقط حرف زائد لُصق في آخره
  const raw = env.RESEND_API_KEY;
  const key = (raw?.match(/re_[A-Za-z0-9]{8}_[A-Za-z0-9]{24}/) ?? raw?.match(/re_[A-Za-z0-9_-]{8,}/))?.[0];
  return key ? { key, from: env.MAIL_FROM?.trim() || "hello@gethisba.com" } : null;
}

/** وصف المفتاح للسجل دون كشفه: طوله وأطوال أجزائه بين الشرطات */
export const keyShape = (raw: string | undefined) => `length=${raw?.length ?? 0} re_=${/^re_/.test(raw ?? "")} plain=${/^re_[A-Za-z0-9_-]+$/.test(raw ?? "")} parts=${(raw ?? "").split("_").map((x) => x.length).join("-")}`;

export type MailPurpose = "add" | "reset";

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** رد صاحب التطبيق على ملاحظة مستخدم. النصان كتبهما أشخاص، فيُهرَّبان قبل وضعهما في HTML */
export function replyMail(body: string, reply: string, appUrl: string): { subject: string; text: string; html: string } {
  const quote = body.length > 500 ? body.slice(0, 500) + "…" : body;
  const link = `${appUrl}/?open=feedback`;
  const box = (v: string, style: string) => `<div dir="auto" style="white-space:pre-wrap;${style}">${esc(v)}</div>`;
  return {
    subject: "رد على ملاحظتك في حسبة · Reply to your Hasba feedback",
    text: ["وصلك رد على ملاحظتك في حسبة:", "", reply, "", "ملاحظتك:", quote, "", `افتح حسبة: ${link}`].join("\n"),
    html: `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:16px;line-height:1.7;color:#14213d;max-width:480px;margin:auto;padding:16px"><p>وصلك رد على ملاحظتك في حسبة:</p>${box(reply, "background:#f4f1ea;border-radius:12px;padding:12px 16px")}<p style="color:#5b6472;margin:20px 0 4px">ملاحظتك:</p>${box(quote, "color:#5b6472")}<p style="margin-top:24px"><a href="${esc(link)}">افتح حسبة · Open Hasba</a></p></div>`,
  };
}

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
