// استعادة الرمز السري بالبريد: استدعاء دوال القاعدة وترجمة ردودها. الحدود والتحقق كلها داخل القاعدة.

import type { SupabaseClient } from "@supabase/supabase-js";

export interface EmailRecovery {
  /** هل الإرسال مفعّل على الخادم؟ */
  ready(): Promise<boolean>;
  /** بريد الاستعادة المؤكد لصاحب الجلسة */
  current(): Promise<string | null>;
  start(email: string, pin: string): Promise<void>;
  confirm(code: string): Promise<void>;
  remove(pin: string): Promise<void>;
  /** لا يخبر هل للرقم حساب أو بريد */
  resetStart(phone: string): Promise<void>;
  resetFinish(phone: string, code: string, pin: string): Promise<void>;
}

export function recoveryMessage(status: unknown): string | null {
  switch (status) {
    case "ok": return null;
    case "bad_email": return "البريد غير صحيح. مثال: name@example.com";
    case "bad_pin": return "الرمز السري غير صحيح";
    case "no_pin": return "حسابك يدخل برسالة فقط، ولا يستخدم رمزًا سريًا.";
    case "rate": return "طلبات كثيرة. انتظر دقيقة ثم حاول، والحد 3 رموز في الساعة و6 في اليوم.";
    case "bad_code": return "الرمز غير صحيح أو انتهت صلاحيته. اطلب رمزًا جديدًا.";
    default: return "خدمة البريد غير متاحة الآن. حاول بعد قليل.";
  }
}

export const looksLikeEmail = (v: string) => /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(v.trim()) && v.trim().length <= 200;

export function emailRecovery(sb: SupabaseClient): EmailRecovery {
  const call = async (fn: string, args: Record<string, string> = {}) => {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new Error(recoveryMessage(null)!);
    return data as unknown;
  };
  const must = async (fn: string, args: Record<string, string>) => {
    const msg = recoveryMessage(await call(fn, args));
    if (msg) throw new Error(msg);
  };
  return {
    ready: async () => {
      try {
        const r = await fetch("/api/mail-hook");
        return r.ok && (await r.json()).ready === true;
      } catch {
        return false;
      }
    },
    current: async () => (await call("recovery_email_get")) as string | null,
    start: (email, pin) => must("recovery_email_start", { new_email: email.trim(), pin }),
    confirm: (code) => must("recovery_email_confirm", { code }),
    remove: (pin) => must("recovery_email_remove", { pin }),
    resetStart: async (phone) => void (await call("pin_reset_start", { phone })),
    resetFinish: (phone, code, pin) => must("pin_reset_finish", { phone, code, new_pin: pin }),
  };
}
