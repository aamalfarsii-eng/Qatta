import { test } from "node:test";
import assert from "node:assert/strict";
import { daysPresent, itemShareWeights, presentOn } from "../src/lib/accounting.ts";
import type { ExpenseItem, Participant } from "../src/types/budget.ts";

const p = (id: string, from?: string, to?: string, weight = 1) => ({ id, eventId: "e", profileId: null, displayName: id, phoneNormalized: null, weight, createdAt: "", activeFrom: from ?? null, activeTo: to ?? null }) as Participant;
const item = (extra: Partial<ExpenseItem>) => ({ id: "i", excludedParticipantIds: [], dueDate: null, ...extra }) as unknown as ExpenseItem;

test("اللي وصل متأخر ما ينقسم عليه مصروف قبل وصوله", () => {
  const ps = [p("a"), p("b", "2027-01-03")];
  assert.equal(presentOn(ps[1], "2027-01-02"), false);
  assert.deepEqual(itemShareWeights(item({ dueDate: "2027-01-02" }), ps).map((w) => w.id), ["a"]);
  assert.deepEqual(itemShareWeights(item({ dueDate: "2027-01-04" }), ps).map((w) => w.id), ["a", "b"]);
});
test("القسمة بالأيام: أيام الحضور × الحصة", () => {
  const ps = [p("a"), p("b", "2027-01-03", "2027-01-04", 2)];
  assert.equal(daysPresent(ps[1], "2027-01-01", "2027-01-05"), 2);
  const w = itemShareWeights(item({ splitRule: { mode: "weight", shares: {}, byDays: { from: "2027-01-01", to: "2027-01-05" } } }), ps);
  assert.deepEqual(w, [{ id: "a", weight: 5 }, { id: "b", weight: 4 }]);
});
test("الشهري (شهور مو أيام) ما يتأثر", () => {
  assert.equal(presentOn(p("m", "2027-02"), "2027-01-15"), true);
});
