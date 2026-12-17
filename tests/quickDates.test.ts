import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, firstOfNextMonth, nextThursday, quickDates } from "../src/lib/quickDates.ts";

test("حساب التواريخ عبر الأشهر والسنين", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(firstOfNextMonth("2026-12-17"), "2027-01-01");
});
test("الخميس الجاي", () => {
  assert.equal(nextThursday("2026-12-17"), "2026-12-24"); // 17 ديسمبر 2026 خميس
  assert.equal(nextThursday("2026-12-15"), "2026-12-17");
});
test("قوائم الماضي والمستقبل", () => {
  assert.deepEqual(quickDates("past", "2026-12-17").map((q) => q.value), ["2026-12-17", "2026-12-16", "2026-12-15"]);
  assert.equal(quickDates("future", "2026-12-17").length, 5);
});
