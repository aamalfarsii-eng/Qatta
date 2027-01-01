import { test } from "node:test";
import assert from "node:assert/strict";
import { priceBefore } from "../src/lib/priceCompare.ts";
import type { Bill } from "../src/lib/bills.ts";

const bill = (id: string, date: string, price: string, qty = "1", name = "حليب المراعي"): Bill => ({ id, vendor: "متجر", ref: "", date, amount: price, currency: "SAR", folder: "", notes: "", filename: "", updated: 0, products: [{ name, price, qty, serial: "", until: "" }] });

test("يقارن سعر الوحدة بآخر شراء أقدم لنفس الصنف", () => {
  const a = bill("a", "2026-11-01", "10"), b = bill("b", "2026-12-01", "12"), c = bill("c", "2027-01-01", "26", "2");
  const r = priceBefore(c, c.products[0], [a, b, c]);
  assert.deepEqual(r && { date: r.date, unit: r.unit, diff: r.diff }, { date: "2026-12-01", unit: 12, diff: 1 });
  assert.equal(priceBefore(a, a.products[0], [a, b, c]), null);
  assert.equal(priceBefore(c, c.products[0], [bill("x", "2026-10-01", "5", "1", "خبز")]), null);
});
