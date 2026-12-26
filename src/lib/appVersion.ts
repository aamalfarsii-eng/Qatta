// الصفحة قد تبقى مفتوحة في الجوال أيامًا، فتعمل بنسخة قديمة بعد كل نشر. هنا نعرف ذلك ونقرر متى نحدّثها.

/** رقم هذه النسخة من الموقع، وفارغ في التطوير */
export const BUILD = process.env.NEXT_PUBLIC_BUILD ?? "";

/** النسخة المنشورة الآن إن اختلفت عن هذه الصفحة */
export async function newerBuild(mine = BUILD): Promise<string | null> {
  if (!mine) return null;
  try {
    const res = await fetch("/api/version", { cache: "no-store" });
    const live = res.ok ? ((await res.json()) as { build?: unknown }).build : null;
    return typeof live === "string" && live && live !== mine ? live : null;
  } catch { return null; }
}

/** غياب يكفي لنحدّث الصفحة وحدها عند الرجوع. الغياب القصير قد يكون لقراءة رمز الدخول من الرسائل */
export const AWAY_MS = 5 * 60_000;
/** حقل كتابة أو نافذة مفتوحة: صاحبها في منتصف شيء */
export const HANDS_FULL = "input:not([type=search]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]),textarea,[role=dialog],[role=alertdialog]";

export const updateNow = (awayMs: number, handsFull: boolean) => awayMs >= AWAY_MS && !handsFull;
