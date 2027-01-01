import { test } from "node:test";
import assert from "node:assert/strict";
import { releaseSavings } from "../src/lib/accounting.ts";

const base = { eventId: "e", categoryKey: "food", title: "x", status: "paid" } as const;

test("الوفر من البند المدفوع يرجع للمتاح، والباقي ما يتغير", () => {
  const items = [
    { ...base, id: "a", plannedAmount: 500, actualAmount: 420 },
    { ...base, id: "b", plannedAmount: 300, actualAmount: 350 },
    { ...base, id: "c", plannedAmount: 200, actualAmount: null, status: "planned" },
    { ...base, id: "d", plannedAmount: 0, actualAmount: -50 },
  ] as never[];
  const r = releaseSavings(items);
  assert.equal(r.changed, 1);
  assert.equal((r.items[0] as { plannedAmount: number }).plannedAmount, 420);
  assert.deepEqual(r.items.slice(1), items.slice(1));
});
