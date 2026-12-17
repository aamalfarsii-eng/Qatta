import { test } from "node:test";
import assert from "node:assert/strict";
import { upcomingFixed } from "../src/lib/plan.ts";

test("upcomingFixed lists unpaid fixed lines due soon or late", () => {
  const L = (id: string, day: number | null, actual: number | null, kind = "fixed", monthKey = "2026-12") => ({ id, title: id, kind, monthKey, day, actual, planned: 50 });
  const out = upcomingFixed([L("netflix", 20, null), L("rent", 1, null), L("paid", 18, 50), L("far", 30, null), L("noday", null, null), L("var", 18, null, "variable"), L("old", 18, null, "fixed", "2026-11")], "2026-12", 17);
  assert.deepEqual(out.map((x) => [x.id, x.late]), [["rent", true], ["netflix", false]]);
});
