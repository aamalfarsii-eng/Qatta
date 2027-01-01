// نسخة سريعة من مصروف البيت: نعرض آخر نسخة فوراً ثم نحدّثها بهدوء من السحابة.
// تُحفظ في ذاكرة الصفحة وفي المتصفح باسم المستخدم، وتنمسح عند الخروج.

import type { Household, PlanBundle } from "@/types/plan";
import type { Profile } from "@/types/budget";
import type { PlanStore } from "./planStorage";
import { isFresh } from "./eventsCache.ts";

export const PLAN_SNAPSHOT_KEY = "qatta-plan-snap";
export const PLAN_SNAPSHOT_EVENT = "hisba-plan-snap";

export interface PlanSnapshot {
  profileId: string;
  households: Household[];
  plan: PlanBundle | null;
  at: number;
}

let memory: PlanSnapshot | null = null;
// آخر تحميل كامل من الخادم: لأي حساب وأي بيت ومتى. الخروج يزيد الدورة فلا يكتب تحميل قديم بيانات حساب خرج
let served: { profileId: string; householdId: string | null; at: number } | null = null;
let epoch = 0;

/** تُسجَّل بعد كل تحميل كامل من الخادم */
export function markPlanServed(profileId: string, householdId: string | null): void {
  served = { profileId, householdId, at: Date.now() };
}

/** تعديل جديد: النسخة القادمة تُطلب من الخادم */
export function expirePlan(): void {
  served = null;
}

/** النسخة الموجودة وصلت من الخادم قبل ثوانٍ، فلا داعي لطلبها ثانية */
export function planServedRecently(profileId: string, householdId: string | null): boolean {
  return served?.profileId === profileId && served.householdId === householdId && isFresh(served.at);
}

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
  // النظرة العامة تعيد قراءة مصروف البيت لما تتحدث النسخة
  if (typeof window.dispatchEvent === "function") window.setTimeout(() => window.dispatchEvent(new Event(PLAN_SNAPSHOT_EVENT)), 0);
  try {
    window.localStorage.setItem(PLAN_SNAPSHOT_KEY, JSON.stringify(memory));
  } catch {
    /* التخزين ممتلئ أو ممنوع: تكفي نسخة الذاكرة */
  }
}

export function clearPlanSnapshot(): void {
  memory = null;
  served = null;
  warming = null;
  epoch += 1;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PLAN_SNAPSHOT_KEY);
  } catch {
    /* لا شيء */
  }
}

let warming: { profileId: string; job: Promise<void> } | null = null;

/** تحميل مسبق جارٍ الآن لهذا الحساب، حتى تنتظره الشاشة بدل أن تطلب نفس البيانات معه */
export const planWarming = (profileId: string): Promise<void> | null => (warming?.profileId === profileId ? warming.job : null);

/** تحميل مسبق وقت فراغ المتصفح، عشان أول فتحة للبيت تطلع جاهزة */
export function warmPlan(profile: Profile, store: PlanStore): Promise<void> {
  if (warming?.profileId === profile.id) return warming.job;
  const mine = epoch;
  const job = (async () => {
    try {
      const saved = window.localStorage.getItem("qatta-plan-active");
      const early = saved ? store.loadPlan(saved).catch(() => null) : null;
      const households = await store.listHouseholds(profile);
      const pick = households.find((h) => h.id === saved) ?? households[0] ?? null;
      let plan: PlanBundle | null = null;
      if (pick) plan = (pick.id === saved && early ? await early : null) ?? (await store.loadPlan(pick.id));
      if (mine !== epoch) return;
      writePlanSnapshot(profile.id, households, plan);
      markPlanServed(profile.id, plan?.household.id ?? null);
    } catch {
      /* ما يضر: الصفحة تحمّل بنفسها لما تنفتح */
    }
  })();
  warming = { profileId: profile.id, job };
  return job;
}
