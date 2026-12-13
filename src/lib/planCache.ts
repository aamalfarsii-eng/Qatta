// نسخة سريعة من مصروف البيت: نعرض آخر نسخة فوراً ثم نحدّثها بهدوء من السحابة.
// تُحفظ في ذاكرة الصفحة وفي المتصفح باسم المستخدم، وتنمسح عند الخروج.

import type { Household, PlanBundle } from "@/types/plan";
import type { Profile } from "@/types/budget";
import type { PlanStore } from "./planStorage";

export const PLAN_SNAPSHOT_KEY = "qatta-plan-snap";

export interface PlanSnapshot {
  profileId: string;
  households: Household[];
  plan: PlanBundle | null;
  at: number;
}

let memory: PlanSnapshot | null = null;

export function readPlanSnapshot(profileId: string): PlanSnapshot | null {
  if (memory?.profileId === profileId) return memory;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PLAN_SNAPSHOT_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw) as PlanSnapshot;
    if (snap?.profileId !== profileId || !Array.isArray(snap.households)) return null;
    memory = snap;
    return snap;
  } catch {
    return null;
  }
}

export function writePlanSnapshot(profileId: string, households: Household[], plan: PlanBundle | null): void {
  memory = { profileId, households, plan, at: Date.now() };
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PLAN_SNAPSHOT_KEY, JSON.stringify(memory));
  } catch {
    /* التخزين ممتلئ أو ممنوع: تكفي نسخة الذاكرة */
  }
}

export function clearPlanSnapshot(): void {
  memory = null;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PLAN_SNAPSHOT_KEY);
  } catch {
    /* لا شيء */
  }
}

let warming: Promise<void> | null = null;

/** تحميل مسبق وقت فراغ المتصفح، عشان أول فتحة للبيت تطلع جاهزة */
export function warmPlan(profile: Profile, store: PlanStore): Promise<void> {
  if (warming) return warming;
  warming = (async () => {
    try {
      const saved = window.localStorage.getItem("qatta-plan-active");
      const early = saved ? store.loadPlan(saved).catch(() => null) : null;
      const households = await store.listHouseholds(profile);
      const pick = households.find((h) => h.id === saved) ?? households[0] ?? null;
      let plan: PlanBundle | null = null;
      if (pick) plan = (pick.id === saved && early ? await early : null) ?? (await store.loadPlan(pick.id));
      writePlanSnapshot(profile.id, households, plan);
    } catch {
      /* ما يضر: الصفحة تحمّل بنفسها لما تنفتح */
    }
  })();
  return warming;
}
