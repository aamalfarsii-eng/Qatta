import { test } from "node:test";
import assert from "node:assert/strict";
import { companionMood, movesOf, newlySettled, readCompanionPrefs, readMoves, writeCompanionPrefs, writeMoves } from "../src/lib/companion.ts";
import type { EventSummary } from "../src/types/budget.ts";

const ev = (o: Partial<EventSummary>): EventSummary => ({
  id: "e1", name: "رحلة", type: "trip", baseCurrency: "SAR", startDate: null, endDate: null, participantCount: 3,
  plannedTotal: 0, actualTotal: 0, updatedAt: "2027-01-01", isOwner: true, archivedAt: null, ...o,
});

test("حالة الرفيق من البيانات: تحميل، احتفال، تنبيه، انتباه، ترحيب، هدوء", () => {
  assert.equal(companionMood({ loading: true, greeting: true, celebrate: true, items: [{ tone: "danger" }] }), "think");
  assert.equal(companionMood({ loading: false, greeting: true, celebrate: true, items: [{ tone: "danger" }] }), "success");
  assert.equal(companionMood({ loading: false, greeting: true, celebrate: false, items: [{ tone: "calm" }, { tone: "danger" }] }), "nudge");
  assert.equal(companionMood({ loading: false, greeting: true, celebrate: false, items: [{ tone: "attention" }] }), "attention");
  assert.equal(companionMood({ loading: false, greeting: true, celebrate: false, items: [{ tone: "calm" }] }), "hello");
  assert.equal(companionMood({ loading: false, greeting: false, celebrate: false, items: [] }), "calm");
});

test("يحتفل بالتسوية فقط لما تصير التحويلات صفر بعد ما كانت موجودة", () => {
  const before = movesOf([ev({ id: "a", moves: 2 }), ev({ id: "b", moves: 0 }), ev({ id: "p", type: "project", moves: 3 })]);
  assert.deepEqual(before, { a: 2, b: 0 });
  assert.deepEqual(newlySettled(null, [ev({ id: "a" })]), []);
  assert.deepEqual(newlySettled(before, [ev({ id: "a" }), ev({ id: "b" })]).map((e) => e.id), ["a"]);
  assert.deepEqual(newlySettled(before, [ev({ id: "a", moves: 1 })]), []);
  assert.deepEqual(newlySettled(before, [ev({ id: "a", archivedAt: "2027-01-01" })]), []);
});

test("تفضيلات الرفيق والذاكرة تنحفظ لكل حساب", () => {
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  assert.deepEqual(readCompanionPrefs(store), { hidden: false, still: false });
  writeCompanionPrefs({ hidden: true, still: true }, store);
  assert.deepEqual(readCompanionPrefs(store), { hidden: true, still: true });
  writeMoves("u1", { a: 1 }, store);
  assert.deepEqual(readMoves("u1", store), { a: 1 });
  assert.equal(readMoves("u2", store), null);
});
