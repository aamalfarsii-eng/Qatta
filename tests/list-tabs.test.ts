import { test } from "node:test";
import assert from "node:assert/strict";
import { listTabOf, openingTab } from "../src/lib/listTabs.ts";
import type { EventSummary } from "../src/types/budget.ts";

const today = "2026-12-30";
const e = (x: Partial<EventSummary>) => ({ type: "trip", startDate: null, endDate: null, isOwner: true, archivedAt: null, ...x }) as EventSummary;
const run = { income: 1, expenses: 0, net: 1, totalNet: 1 };

test("كل عنصر في تبويب واحد حسب قسمه", () => {
  assert.equal(listTabOf(e({ type: "project" }), today), "first");
  assert.equal(listTabOf(e({ type: "project", running: run }), today), "second");
  assert.equal(listTabOf(e({ type: "project", running: run, archivedAt: "2026-01-01" }), today), "second");
  assert.equal(listTabOf(e({ endDate: "2027-01-02" }), today), "first");
  assert.equal(listTabOf(e({ endDate: "2026-12-01", unsettled: 2 }), today), "second");
  assert.equal(listTabOf(e({ endDate: "2026-12-01", due: { overdue: 1, soon: 0, amount: 5, next: null } }), today), "second");
  assert.equal(listTabOf(e({ endDate: "2026-12-01" }), today), "first", "المنتهي تحت الحالية");
  assert.equal(listTabOf(e({ type: "monthly", isOwner: false }), today), "second");
});
test("يفتح على ما فيه شيء، ويحترم اختيار المستخدم", () => {
  const only = [e({ type: "project", running: run })];
  assert.equal(openingTab(undefined, only, today), "second");
  assert.equal(openingTab("first", only, today), "first");
  assert.equal(openingTab(undefined, [], today), "first");
  assert.equal(openingTab(undefined, [...only, e({ type: "project" })], today), "first");
});
