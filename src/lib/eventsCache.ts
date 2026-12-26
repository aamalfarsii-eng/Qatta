// آخر قائمة أحداث معروفة: تظهر فورًا عند الفتح ثم تُحدّث بهدوء من السحابة، بدل شاشة فارغة وأرقام تقفز.
// تُحفظ على الجهاز باسم الحساب، وتُمسح عند الخروج.

import type { EventSummary } from "../types/budget.ts";

export const EVENTS_SNAPSHOT_KEY = "qatta-events-snap";

/** مدة تكفي فيها نسخة وصلت للتو من الخادم دون طلبها مرة ثانية */
export const FRESH_MS = 30_000;

export const isFresh = (at: number | undefined, now = Date.now(), within = FRESH_MS): boolean => at !== undefined && now - at >= 0 && now - at < within;

export function readEventsSnapshot(profileId: string): EventSummary[] | null {
  try {
    const snap = JSON.parse(window.localStorage.getItem(EVENTS_SNAPSHOT_KEY) ?? "null") as { profileId?: string; events?: unknown } | null;
    if (snap?.profileId !== profileId || !Array.isArray(snap.events)) return null;
    return snap.events as EventSummary[];
  } catch {
    return null;
  }
}

export function writeEventsSnapshot(profileId: string, events: EventSummary[]): void {
  try {
    window.localStorage.setItem(EVENTS_SNAPSHOT_KEY, JSON.stringify({ profileId, events }));
  } catch {
    /* التخزين ممتلئ أو ممنوع: نكمل بدون نسخة */
  }
}

export function clearEventsSnapshot(): void {
  try {
    window.localStorage.removeItem(EVENTS_SNAPSHOT_KEY);
  } catch {
    /* لا شيء */
  }
}

/** يضع ملخص حدث واحد في القائمة مكان نسخته القديمة، والأحدث تعديلًا أولًا */
export function putSummary(list: EventSummary[], next: EventSummary): EventSummary[] {
  return [next, ...list.filter((e) => e.id !== next.id)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
