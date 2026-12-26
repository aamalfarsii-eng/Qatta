import { test } from "node:test";
import assert from "node:assert/strict";
import { EVENTS_SNAPSHOT_KEY, FRESH_MS, clearEventsSnapshot, isFresh, putSummary, readEventsSnapshot, writeEventsSnapshot } from "../src/lib/eventsCache.ts";
import { expirePlan, clearPlanSnapshot, markPlanServed, planServedRecently, planWarming, readPlanSnapshot, warmPlan } from "../src/lib/planCache.ts";
import { staleKeys } from "../src/lib/housekeeping.ts";
import type { EventSummary, Profile } from "../src/types/budget.ts";
import type { PlanStore } from "../src/lib/planStorage.ts";

const box = new Map<string, string>();
(globalThis as Record<string, unknown>).window = {
  localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) },
};
const ev = (id: string, updatedAt: string) => ({ id, updatedAt, name: id }) as unknown as EventSummary;
const who = (id: string) => ({ id }) as Profile;

test("القائمة المحفوظة تظهر لصاحبها فقط، وتُمسح عند الخروج، ولا يحذفها التنظيف", () => {
  writeEventsSnapshot("a", [ev("1", "2026-01-01")]);
  assert.equal(readEventsSnapshot("a")?.length, 1);
  assert.equal(readEventsSnapshot("b"), null);
  assert.deepEqual(staleKeys([EVENTS_SNAPSHOT_KEY]), []);
  clearEventsSnapshot();
  assert.equal(readEventsSnapshot("a"), null);
  box.set(EVENTS_SNAPSHOT_KEY, "{تالف");
  assert.equal(readEventsSnapshot("a"), null);
});

test("ملخص الحدث بعد التعديل يحل محل القديم دون تكرار", () => {
  const list = putSummary([ev("1", "2026-01-02"), ev("2", "2026-01-01")], ev("2", "2026-01-03"));
  assert.deepEqual(list.map((e) => e.id), ["2", "1"]);
  assert.equal(putSummary(list, ev("3", "2026-01-04")).length, 3);
});

test("النسخة الحديثة لها مدة محدودة", () => {
  assert.equal(isFresh(undefined), false);
  assert.equal(isFresh(1000, 1000 + FRESH_MS - 1), true);
  assert.equal(isFresh(1000, 1000 + FRESH_MS), false);
  assert.equal(isFresh(2000, 1000), false);
});

test("مصروف البيت لا يُطلب مرتين، والتعديل يُلزم بطلبه من جديد", () => {
  markPlanServed("a", "h1");
  assert.equal(planServedRecently("a", "h1"), true);
  assert.equal(planServedRecently("a", "h2"), false);
  assert.equal(planServedRecently("b", "h1"), false);
  expirePlan();
  assert.equal(planServedRecently("a", "h1"), false);
});

test("تحميل مسبق ينتهي بعد الخروج لا يحفظ بيانات الحساب الذي خرج", async () => {
  let release = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  const store = { listHouseholds: async () => { await gate; return [{ id: "h1" }]; }, loadPlan: async () => ({ household: { id: "h1" } }) } as unknown as PlanStore;
  const job = warmPlan(who("a"), store);
  assert.ok(planWarming("a"));
  assert.equal(planWarming("b"), null);
  clearPlanSnapshot();
  release();
  await job;
  assert.equal(readPlanSnapshot("a"), null);
  await warmPlan(who("a"), store);
  assert.equal(readPlanSnapshot("a")?.plan?.household.id, "h1");
  assert.equal(planServedRecently("a", "h1"), true);
});
