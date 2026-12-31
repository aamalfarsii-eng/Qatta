// عميل Supabase — يُفعّل تلقائياً عند توفر مفاتيح البيئة، وإلا يعمل التطبيق محلياً.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AUTH_KEY } from "./boot.ts";

/** تنظيف قيمة لُصقت في إعدادات الاستضافة: مسافات، أسطر، علامات تنصيص، أو "NAME=" ملصوق معها */
export function cleanEnvValue(v: string | undefined): string {
  let s = (v ?? "").trim();
  s = s.replace(/^[A-Z_]+\s*=\s*/, ""); // NEXT_PUBLIC_...=value
  s = s.replace(/^["'`]+|["'`]+$/g, "");
  return s.replace(/\s+/g, "");
}

const SUPABASE_URL = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL).replace(/\/+$/, "");
// يقبل الاسم القديم (anon) والجديد (publishable) كما يعرضه Supabase
const SUPABASE_ANON_KEY = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

/** وصف آمن للمفتاح العام للتشخيص (المفتاح العام يُرسل للمتصفح أصلاً) */
export function keyFingerprint(): string {
  const k = SUPABASE_ANON_KEY;
  return `${k.slice(0, 16)}… (${k.length} حرف) — ${SUPABASE_URL.replace(/^https?:\/\//, "")}`;
}

export const isCloudEnabled = (): boolean => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!isCloudEnabled()) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: AUTH_KEY },
    });
  }
  return client;
}

/** العنوان السابق: يبقى شغالًا بلا تحويل، لأن الدخول المحفوظ ونسخ التطبيق المثبتة مربوطة به */
export const OLD_HOST = "qatta.allinlingo.com";

/** الرابط الأساسي للتطبيق (قابل للتغيير عند نقل الدومين دون التأثير على البيانات) */
export function siteUrl(): string {
  // من يفتح حسبة على العنوان القديم ينسخ روابط بالعنوان الجديد
  if (typeof window !== "undefined") return window.location.host === OLD_HOST ? "https://gethisba.com" : window.location.origin;
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://gethisba.com").replace(/\/$/, "");
}
