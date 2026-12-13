import { test } from "node:test";
import assert from "node:assert/strict";
import { linesSum, normalizeReceipt, totalGap } from "../src/lib/receipt.ts";

test("normalizeReceipt: ينظّف الأسطر ويتجاهل الصفرية والفاضية", () => {
  const r = normalizeReceipt({
    vendor: "  مطعم البيك ",
    date: "2026-12-01",
    currency: "sar",
    lines: [
      { title: "وجبة  دجاج", amount: 23.456, categoryKey: "food" },
      { title: "", amount: 5 },
      { title: "خصم", amount: -3 },
      { title: "مويه", amount: 2, categoryKey: "unknown" },
    ],
    total: 27.5,
    confidence: "high",
  });
  assert.equal(r.vendor, "مطعم البيك");
  assert.equal(r.currency, "SAR");
  assert.deepEqual(r.lines, [
    { title: "وجبة دجاج", amount: 23.46, categoryKey: "food" },
    { title: "مويه", amount: 2, categoryKey: null },
  ]);
  assert.equal(r.total, 27.5);
});

test("normalizeReceipt: تاريخ وعملة غير صالحة تصير null", () => {
  const r = normalizeReceipt({ date: "1/12/2026", currency: "ريال", lines: null, confidence: "?" });
  assert.equal(r.date, null);
  assert.equal(r.currency, null);
  assert.equal(r.confidence, "low");
  assert.deepEqual(r.lines, []);
});

test("normalizeReceipt: حد أقصى 40 سطر", () => {
  const lines = Array.from({ length: 60 }, (_, i) => ({ title: `سطر ${i}`, amount: 1 }));
  assert.equal(normalizeReceipt({ lines }).lines.length, 40);
});

test("linesSum و totalGap", () => {
  const lines = [{ amount: 10.1 }, { amount: 20.2 }];
  assert.equal(linesSum(lines), 30.3);
  assert.equal(totalGap(lines, 34.85), 4.55);
  assert.equal(totalGap(lines, 30.3), 0);
  assert.equal(totalGap(lines, null), null);
});
