import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDemoDb, clearDemo, DEMO_KEY, seedDemo } from "../src/lib/demo.ts";
import { computeBalances, computeTotals } from "../src/lib/accounting.ts";

test("بيانات التجربة: رحلة ومشروع ببنود مدفوعة وقطة متوازنة", () => {
  const db = buildDemoDb();
  const bundles = Object.values(db.bundles);
  assert.equal(bundles.length, 2);
  assert.deepEqual(bundles.map((b) => b.event.type).sort(), ["project", "trip"]);
  const trip = bundles.find((b) => b.event.type === "trip")!;
  assert.equal(trip.participants.length, 3);
  const totals = computeTotals(trip);
  assert.equal(totals.actualTotal, 1980 + 2550 + 240 + 60);
  const bal = computeBalances(trip);
  const sum = bal.reduce((s, b) => s + Math.round(b.net * 100), 0);
  assert.equal(sum, 0);
  for (const b of bundles) assert.ok(b.participants.some((p) => p.profileId === db.currentProfileId));
});

test("التجربة تُجهّز مرة واحدة وتُمسح عند الخروج", () => {
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  seedDemo(store);
  const first = mem.get(DEMO_KEY);
  seedDemo(store);
  assert.equal(mem.get(DEMO_KEY), first);
  clearDemo(store);
  assert.equal(mem.has(DEMO_KEY), false);
});
