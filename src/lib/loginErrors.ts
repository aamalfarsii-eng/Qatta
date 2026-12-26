import { isValidPhone, normalizePhone, phoneProblem } from "./phone.ts";

export type LoginField = "name" | "phone" | "password";
export type LoginErrors = Partial<Record<LoginField, string>>;

/** كل أخطاء النموذج دفعة واحدة، حتى لا يصلح المستخدم حقلًا ثم يُفاجأ بالتالي */
export function loginErrors(mode: "signup" | "signin", v: { name: string; phone: string; country: string; password: string }, minPassword: number): LoginErrors {
  const out: LoginErrors = {};
  if (mode === "signup" && !v.name.trim()) out.name = "اكتب اسمك ليظهر للمشاركين";
  if (!isValidPhone(normalizePhone(v.phone, v.country))) out.phone = phoneProblem(v.phone, v.country) ?? "اكتب رقم الجوال";
  if (v.password.length < (mode === "signup" ? minPassword : 1)) out.password = mode === "signup" ? `الرمز السري لازم يكون ${minPassword} خانات أو أكثر` : "اكتب الرمز السري";
  return out;
}

/** الترتيب الظاهر على الشاشة: ينتقل المؤشر إلى أول حقل فيه خطأ */
export const firstLoginError = (e: LoginErrors): LoginField | null => (["name", "phone", "password"] as const).find((f) => e[f]) ?? null;
