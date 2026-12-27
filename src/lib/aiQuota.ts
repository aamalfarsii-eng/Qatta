// حد يومي لكل ميزة ذكاء اصطناعي، لكل حساب. يُستخدم في الخادم فقط، بعد فحص الطلب وقبل استدعاء النموذج مباشرة.
import { createClient } from "@supabase/supabase-js";
import { cleanEnvValue } from "./supabase.ts";

/** كافية لأي استخدام عادي، وتوقف الاستنزاف. قاعدة البيانات تقبل حتى 100 */
export const AI_LIMITS = { receipt: 40, expense: 30, booking: 20, "bill-question": 40, project: 15, "read-bill": 60 } as const;
export type AiKind = keyof typeof AI_LIMITS;
export type AiGate = "ok" | "signin" | "limit" | "unavailable";

export const bearer = (req: Request) => req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? "";

/** ok: خُصمت محاولة من حد اليوم. أي شيء آخر يعني لا تستدعِ النموذج */
export async function aiGate(token: string, kind: AiKind): Promise<AiGate> {
  const url = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  if (!token || !url || !key) return "signin";
  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: "Bearer " + token } } });
    if (!(await db.auth.getUser(token)).data.user) return "signin";
    const { data, error } = await db.rpc("bump_ai_usage", { p_kind: kind, p_limit: AI_LIMITS[kind] });
    if (error || typeof data !== "number") return "unavailable";
    return data < 0 ? "limit" : "ok";
  } catch {
    return "unavailable";
  }
}

export const LIMIT_TEXT = "وصلت حد القراءة الذكية لليوم. يتجدد بكرة.";
