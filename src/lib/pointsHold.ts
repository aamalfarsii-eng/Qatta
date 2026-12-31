// حجز النقاط في الخادم قبل استدعاء الذكاء الاصطناعي، ثم تثبيتها إذا نجح أو إرجاعها إذا ما نجح.
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { cleanEnvValue } from "./supabase.ts";
import { parseShort, shortText, type PointKind } from "./points.ts";

export type Hold = { ok: true; settle: (ok: boolean) => Promise<void> } | { ok: false; status: 402 | 503; error: string };

export async function holdPoints(token: string, kind: PointKind): Promise<Hold> {
  const free: Hold = { ok: true, settle: async () => undefined };
  const down: Hold = { ok: false, status: 503, error: "تعذّر التحقق من نقاطك، جرّب بعد شوي" };
  try {
    const db = createClient(
      cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL),
      cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
      { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: "Bearer " + token } } },
    );
    // المفتاح يبقى في الخادم، والقاعدة تعرف بصمته فقط: لا أحد غير الخادم يقدر يرجّع نقاط هذا الاستخدام
    const key = randomBytes(24).toString("hex");
    const { data, error } = await db
      .rpc("points_hold", { p_kind: kind, p_hash: createHash("sha256").update(key).digest("hex") })
      .abortSignal(AbortSignal.timeout(6000));
    if (error) {
      if (error.code === "PGRST202") return free; // ملف النقاط لم يُشغَّل بعد
      const short = parseShort(error.message);
      return short ? { ok: false, status: 402, error: shortText(short.need, short.have, "ar") } : down;
    }
    const id = (data as { id?: string } | null)?.id;
    if (!id) return free;
    let settled = false;
    return {
      ok: true,
      async settle(ok) {
        if (settled) return;
        settled = true;
        // إذا ما وصل هذا الطلب ترجع النقاط لصاحبها بعد ربع ساعة
        const { error: e } = await db.rpc("points_settle", { p_id: id, p_key: key, p_ok: ok }).abortSignal(AbortSignal.timeout(6000));
        if (e) console.error("points-settle", kind, e.code);
      },
    };
  } catch {
    return down;
  }
}
