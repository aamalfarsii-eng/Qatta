// قياس التكلفة الحقيقية لكل استخدام ذكي (المرحلة الأولى من خطة النقاط). لا يخصم شيئًا ولا يظهر للمستخدم.
// في الخادم فقط: يُسجَّل عدد الكلمات المستهلكة وتكلفتها، دون أي محتوى من الفاتورة أو الرحلة.
import { createClient } from "@supabase/supabase-js";
import { cleanEnvValue } from "./supabase.ts";
import type { AiKind } from "./aiQuota.ts";

export type CostKind = AiKind | "travel" | "insights";

/** دولار لكل مليون وحدة، من صفحة أسعار Claude الرسمية (31 ديسمبر 2026). above: سعر الطلب الذي يتجاوز 100 ألف وحدة */
const PRICES: Record<string, { in: number; out: number; above?: { in: number; out: number } }> = {
  "claude-haiku-5-5": { in: 0.1, out: 0.5, above: { in: 0.5, out: 2.5 } },
  "claude-sonnet-4-6": { in: 3, out: 15 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-sonnet-5-6": { in: 2, out: 10 },
  "claude-opus-5-5": { in: 4, out: 20 },
  "claude-opus-5-6": { in: 4, out: 20 },
};
const SEARCH_USD = 0.01;

type Tokens = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};
export type MeteredMessage = {
  model: string;
  usage: Tokens & { iterations?: (Tokens & { model?: string | null })[] | null; server_tool_use?: { web_search_requests?: number | null } | null };
};

function tokensUsd(model: string, t: Tokens): number | null {
  const base = PRICES[model.replace(/-\d{8}$/, "")];
  if (!base) return null;
  const write = t.cache_creation_input_tokens ?? 0, read = t.cache_read_input_tokens ?? 0;
  const p = base.above && t.input_tokens + write + read > 100_000 ? base.above : base;
  return ((t.input_tokens + write * 1.25 + read * 0.1) * p.in + t.output_tokens * p.out) / 1e6;
}

/** تكلفة رد واحد بالدولار، أو null إذا كان النموذج بلا سعر معروف هنا */
export function messageUsd(m: MeteredMessage): number | null {
  // الرد الواحد قد يمر بأكثر من جولة أو نموذج بديل، ولكل جولة حجمها وسعرها
  const rounds = m.usage.iterations?.length ? m.usage.iterations : [m.usage];
  let sum = (m.usage.server_tool_use?.web_search_requests ?? 0) * SEARCH_USD;
  for (const r of rounds) {
    const usd = tokensUsd(("model" in r && r.model) || m.model, r);
    if (usd == null) return null;
    sum += usd;
  }
  return sum;
}

/** يجمع ردود استخدام واحد ثم يسجلها سطرًا واحدًا. تعذّر التسجيل لا يؤثر على المستخدم أبدًا */
export function costMeter(token: string, kind: CostKind) {
  const seen: MeteredMessage[] = [];
  return {
    add: <T extends MeteredMessage>(m: T): T => (seen.push(m), m),
    async save(ok: boolean): Promise<void> {
      if (!seen.length) return; // لم يصل رد، فلا تكلفة معروفة
      try {
        const costs = seen.map(messageUsd);
        const all = seen.flatMap((m) => (m.usage.iterations?.length ? m.usage.iterations : [m.usage]));
        const db = createClient(
          cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL),
          cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
          { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: "Bearer " + token } } },
        );
        const { error } = await db
          .rpc("log_ai_cost", {
            p_kind: kind,
            p_model: seen[seen.length - 1].model.slice(0, 60),
            p_input: all.reduce((n, t) => n + t.input_tokens + (t.cache_creation_input_tokens ?? 0) + (t.cache_read_input_tokens ?? 0), 0),
            p_output: all.reduce((n, t) => n + t.output_tokens, 0),
            p_searches: seen.reduce((n, m) => n + (m.usage.server_tool_use?.web_search_requests ?? 0), 0),
            p_usd: costs.some((c) => c == null) ? null : costs.reduce<number>((n, c) => n + (c ?? 0), 0),
            p_ok: ok,
          })
          .abortSignal(AbortSignal.timeout(4000));
        // قبل تشغيل الترحيل لا توجد الدالة
        if (error && error.code !== "PGRST202") console.error("ai-cost", kind, error.code);
      } catch (e) {
        console.error("ai-cost", kind, (e as Error).name);
      }
    },
  };
}
