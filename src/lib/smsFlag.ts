import { isCloudEnabled } from "./supabase";

/**
 * الدخول برمز SMS عبر Supabase Auth وتوكيد.
 * يظهر في معاينات Vercel دائمًا للاختبار، وفي الإنتاج فقط بعد ضبط NEXT_PUBLIC_SMS_LOGIN=1.
 */
export function smsLoginEnabled(): boolean {
  if (!isCloudEnabled()) return false;
  if (process.env.NEXT_PUBLIC_SMS_LOGIN === "1") return true;
  if (process.env.NEXT_PUBLIC_SMS_LOGIN === "0") return false;
  return process.env.NEXT_PUBLIC_VERCEL_ENV === "preview";
}
