import { test } from "node:test";
import assert from "node:assert/strict";
import { quickSplit } from "../src/lib/quickSplit.ts";

test("قسمة متساوية بدون كسور", () => {
  assert.deepEqual(quickSplit(480, 4), { grand: 480, each: 120, surplus: 0 });
});

test("الكسور تتقرّب للأعلى بالهللة حتى ما ينقص المجموع", () => {
  assert.deepEqual(quickSplit(100, 3), { grand: 100, each: 33.34, surplus: 0.02 });
});

test("الإكرامية والتقريب للريال", () => {
  assert.deepEqual(quickSplit(250, 3, 10, true), { grand: 275, each: 92, surplus: 1 });
});

test("مدخل غير صالح", () => {
  assert.equal(quickSplit(0, 3), null);
  assert.equal(quickSplit(100, 0), null);
  assert.equal(quickSplit(Number.NaN, 2), null);
});
