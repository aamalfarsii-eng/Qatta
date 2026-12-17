// بقايا الوضع المحلي القديم: قبل ربط الحسابات بالسحابة كانت البيانات تُحفظ في المتصفح فقط.
// في وضع السحابة لا يقرؤها التطبيق، لكنها تبقى على الجهاز (اسم ورقم وأحداث).
// لا نحذفها تلقائيًا لأنها قد تكون النسخة الوحيدة؛ نعرضها للمستخدم ليُنزّلها أو يحذفها.

export const LEGACY_LOCAL_KEY = "qatta:v1:db";

export interface LegacySummary {
  events: number;
  profiles: number;
  names: string[];
}

/** ملخص آمن لمحتوى المفتاح القديم، أو null إن كان فارغًا أو تالفًا */
export function legacySummary(raw: string | null): LegacySummary | null {
  if (!raw) return null;
  try {
    const db = JSON.parse(raw) as { profiles?: unknown; bundles?: unknown };
    const profiles = Array.isArray(db.profiles) ? db.profiles.length : 0;
    const bundles = db.bundles && typeof db.bundles === "object" ? Object.values(db.bundles as Record<string, { event?: { name?: unknown } }>) : [];
    if (!profiles && !bundles.length) return null;
    const names = bundles.map((b) => (typeof b?.event?.name === "string" ? b.event.name : "")).filter(Boolean).slice(0, 5);
    return { events: bundles.length, profiles, names };
  } catch {
    return null;
  }
}

/** نسخة للتنزيل بدون بصمات الرموز السرية */
export function legacyExport(raw: string): string {
  const db = JSON.parse(raw) as Record<string, unknown>;
  delete db.secrets;
  return JSON.stringify({ app: "حسبة", source: "local-v1", exportedAt: new Date().toISOString(), data: db }, null, 2);
}
