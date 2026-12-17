import { test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
};

const { getPlanStore, missingTable, sortEntries } = await import("../src/lib/planStorage.ts");
const { DEFAULT_SETTINGS } = await import("../src/types/plan.ts");

const entry = (id: string, spentOn: string, createdAt: string, lineId = "L1", householdId = "H") => ({ id, householdId, lineId, amount: 10, spentOn, note: null, createdBy: null, createdAt });

test("missingTable recognises an absent table", () => {
  assert.equal(missingTable({ code: "PGRST205", message: "Could not find the table 'public.money_line_entries'" }), true);
  assert.equal(missingTable({ code: "42P01" }), true);
  assert.equal(missingTable({ code: "42501", message: "permission denied" }), false);
});

test("sortEntries: newest day first, then newest created", () => {
  const out = sortEntries([entry("a", "2026-12-01", "1"), entry("b", "2026-12-05", "1"), entry("c", "2026-12-05", "2")]);
  assert.deepEqual(out.map((e) => e.id), ["c", "b", "a"]);
});

test("local store keeps entries per line and drops them with the line", async () => {
  const store = getPlanStore();
  assert.equal(store.mode, "local");
  const profile = { id: "P", displayName: "أحمد", phoneNormalized: "+966500000000" } as never;
  const hid = await store.createHousehold(profile, { name: "بيتنا", currency: "SAR", settings: DEFAULT_SETTINGS });
  const line = { id: "L1", householdId: hid } as never;
  await store.addEntry(entry("e1", "2026-12-01", "1", "L1", hid));
  await store.addEntry(entry("e2", "2026-12-03", "2", "L1", hid));
  await store.addEntry(entry("x", "2026-12-03", "3", "L2", hid));
  assert.deepEqual((await store.listEntries(line))!.map((e) => e.id), ["e2", "e1"]);
  await store.deleteEntry(entry("e2", "", "", "L1", hid));
  assert.deepEqual((await store.listEntries(line))!.map((e) => e.id), ["e1"]);
  // حذف السطر يمسح حركاته (لو السطر موجود)
  const raw = JSON.parse(mem.get("qatta-plan-v1")!);
  raw[hid].lines.push({ id: "L1", householdId: hid });
  mem.set("qatta-plan-v1", JSON.stringify(raw));
  await store.deleteLines(["L1"]);
  assert.deepEqual(await store.listEntries(line), []);
  assert.equal(JSON.parse(mem.get("qatta-plan-v1")!)[hid].entries.length, 1);
});
