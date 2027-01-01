import { test } from "node:test";
import assert from "node:assert/strict";
import { recentOps } from "../src/lib/pulse.ts";

test("آخر العمليات: المدفوع فقط، الأحدث أول، بعملة الحدث", () => {
  const ev = (id: string, items: unknown[]) => ({ event: { id, name: id, type: "trip" as const, baseCurrency: "SAR" }, items: items as never[] });
  const r = recentOps([
    ev("a", [{ id: "1", title: "غداء", actualAmount: 120, updatedAt: "2027-01-01T10:00:00Z" }, { id: "2", title: "مخطط", actualAmount: null, updatedAt: "2027-01-02T10:00:00Z" }]),
    ev("b", [{ id: "3", title: "فندق", actualAmount: 100, exchangeRate: 3.75, updatedAt: "2027-01-01T12:00:00Z" }, { id: "4", title: "مسترجع", actualAmount: -50, updatedAt: "2026-12-30T12:00:00Z" }]),
  ], 5);
  assert.deepEqual(r.map((x) => x.id), ["3", "1", "4"]);
  assert.equal(r[0].amount, 375);
  assert.equal(r[2].amount, -50);
});
