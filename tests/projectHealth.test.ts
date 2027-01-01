import { test } from "node:test";
import assert from "node:assert/strict";
import { projectHealth } from "../src/lib/projectReport.ts";

test("صحة المشروع: مثال ملحق البيت من المراجعة", () => {
  const pay = { id: "p", dueDate: "2027-01-06" } as never;
  const h = projectHealth(0.44, {
    day: "2027-01-02",
    totals: { plannedWithContingency: 85000, actualTotal: 39350 } as never,
    payments: [pay],
    due: () => 20000,
  });
  assert.equal(h.donePct, 44);
  assert.equal(h.spentPct, 46.3);
  assert.equal(h.gap, 2.3);
  assert.equal(h.tone, "balanced");
  assert.equal(h.nextAmount, 20000);
  assert.equal(h.afterNext, 25650);
});
