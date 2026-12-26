import { test } from "node:test";
import assert from "node:assert/strict";
import { daysLabel, heroStats, sharedTotals } from "../src/lib/heroStats.ts";

const ev = (name: string, startDate: string | null, endDate: string | null, actualTotal = 0, plannedTotal = 0, baseCurrency = "SAR", archivedAt: string | null = null) => ({ name, startDate, endDate, actualTotal, plannedTotal, baseCurrency, archivedAt });

test("الجاري والقادم والمجموع", () => {
  const s = heroStats([ev("أبها", "2026-12-24", "2026-12-30", 100, 500), ev("عرس", "2026-12-15", "2026-12-20", 900, 800), ev("قديم", "2026-01-01", "2026-01-03", 50), ev("مؤرشف", null, null, 70, 0, "SAR", "x")], "2026-12-17");
  assert.equal(s.active, 2);
  assert.equal(s.ongoing, "عرس");
  assert.deepEqual(s.next, { name: "أبها", days: 7 });
  assert.deepEqual(s.spent, { amount: 1000, currency: "SAR" });
  assert.equal(s.over, 1);
});
test("عملات مختلفة بلا مجموع", () => {
  assert.equal(heroStats([ev("أ", null, null, 1, 0, "SAR"), ev("ب", null, null, 1, 0, "USD")], "2026-12-17").spent, null);
});
test("صياغة الأيام", () => {
  assert.equal(daysLabel(1), "بكرة");
  assert.equal(daysLabel(7), "بعد 7 أيام");
  assert.equal(daysLabel(20), "بعد 20 يومًا");
});
test("مجموع المصاريف المشتركة", () => {
  assert.deepEqual(sharedTotals([ev("جيران", null, null, 1500, 1500), ev("استراحة", null, null, 300, 200)]), { count: 2, planned: 1700, spent: 1800, currency: "SAR", over: 1 });
  assert.equal(sharedTotals([ev("أ", null, null, 1, 0, "SAR"), ev("ب", null, null, 1, 0, "USD")]).currency, null);
});
