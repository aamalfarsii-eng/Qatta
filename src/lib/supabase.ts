// عميل Supabase — يُفعّل تلقائياً عند توفر مفاتيح البيئة، وإلا يعمل التطبيق محلياً.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
// يقبل الاسم القديم (anon) والجديد (publishable) كما يعرضه Supabase
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";

export const isCloudEnabled = (): boolean => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!isCloudEnabled()) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "qatta-auth" },
    });
  }
  return client;
}

/** الرابط الأساسي للتطبيق (قابل للتغيير عند نقل الدومين دون التأثير على البيانات) */
export function siteUrl(): string {
  if (typeof window !== "undefined") return window.location.origin;
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://qatta.allinlingo.com").replace(/\/$/, "");
}
