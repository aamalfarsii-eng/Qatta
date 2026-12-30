import type { EventSummary } from "../types/budget.ts";

/**
 * المنتهي يُعرف من بياناته، فلا يُنقل باليد: المشروع إذا اكتمل، والحدث إذا فات موعده،
 * وبشرط ألا يبقى عليه دفعات أو تحويلات. ما أُخفي قديمًا باليد يُعدّ منتهيًا حتى يُرجعه مالكه.
 */
export function isFinished(e: EventSummary, today: string): boolean {
  return !!e.archivedAt || finishedByItself(e, today);
}

export function finishedByItself(e: EventSummary, today: string): boolean {
  if (e.type === "monthly" || e.running || e.due) return false;
  if (e.type === "project") {
    const st = e.projectStats;
    return !!st && !st.restricted && st.progress === 100 && !st.late && !st.review;
  }
  return pastDate(e, today) && !e.unsettled;
}

/** فات موعده. السفرة بلا تاريخ نهاية لا نعرف متى تنتهي، أما الحفلة والمناسبة فيومها هو موعدها */
export function pastDate(e: Pick<EventSummary, "type" | "startDate" | "endDate">, today: string): boolean {
  const last = e.endDate ?? (e.type === "trip" ? null : e.startDate);
  return !!last && last < today;
}
