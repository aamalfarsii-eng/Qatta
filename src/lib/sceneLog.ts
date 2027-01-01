import { getSupabase } from "./supabase";

/** يسجل مدينة رحلة ما لها رسمة خاصة، مرة وحدة لكل رحلة ومدينة على هذا الجهاز.
 *  ما يرسل إلا اسم المدينة ودولتها (إن عرفناها)، والقاعدة تجمع عدد مرات ظهورها. */
export function logMissingScenes(eventId: string, missing: { city: string; country: string | null }[]) {
  if (typeof window === "undefined" || !missing.length) return;
  const db = getSupabase();
  if (!db) return;
  for (const m of missing.slice(0, 4)) {
    const key = `hisba:scene-miss:${eventId}:${m.city.toLowerCase()}`;
    try {
      if (localStorage.getItem(key)) continue;
      localStorage.setItem(key, "1");
    } catch {
      continue;
    }
    // لو فشل الطلب نمسح العلامة عشان نحاول مرة ثانية لاحقًا بدل ما تضيع المدينة
    const retry = () => { try { localStorage.removeItem(key); } catch { /* */ } };
    void db.rpc("log_missing_scene", { p_city: m.city.slice(0, 60), p_country: m.country }).then(({ error }) => { if (error) retry(); }, retry);
  }
}
