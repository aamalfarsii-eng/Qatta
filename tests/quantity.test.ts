import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanQty, qtyField, qtyFromLine, qtyOf, rescale, unitPrice, withQty } from "../src/lib/quantity.ts";
import { parseBill } from "../src/lib/billParse.ts";

// كل البيانات هنا وهمية للاختبار
test("cleanQty: يقبل الأرقام الموجبة والأرقام العربية ويرفض الصفر والسالب", () => {
  assert.equal(cleanQty("3"), 3);
  assert.equal(cleanQty("٣"), 3);
  assert.equal(cleanQty("1٫5"), 1.5);
  assert.equal(cleanQty(0.25), 0.25);
  for (const v of ["0", "-2", "", "abc", 10000, null, undefined]) assert.equal(cleanQty(v), null, String(v));
});

test("qtyField و qtyOf: الكمية ١ ما تنحفظ، والافتراضي ١", () => {
  assert.equal(qtyField(1), undefined);
  assert.equal(qtyField(null), undefined);
  assert.equal(qtyField(4), "4");
  assert.equal(qtyOf({}), 1);
  assert.equal(qtyOf({ qty: "4" }), 4);
  assert.equal(qtyOf({ qty: "x" }), 1);
});

test("سعر الوحدة وتغيير الكمية يثبت سعر الوحدة", () => {
  assert.equal(unitPrice(15, 3), 5);
  assert.equal(unitPrice(10, 3), 3.33);
  assert.equal(unitPrice(1.5, 2, "KWD"), 0.75);
  assert.equal(rescale(15, 3, 5), 25);
  assert.equal(rescale(15, 3, 1), 5);
  assert.equal(rescale(9.99, 1, 3), 29.97);
  assert.equal(rescale(100, 1, 3, "JPY"), 300);
  assert.equal(rescale(15, 0, 2), 15);
});

test("withQty: اسم البند في الحدث يحمل الكمية لو أكثر من ١", () => {
  assert.equal(withQty("بيبسي", 1), "بيبسي");
  assert.equal(withQty("بيبسي", 3), "بيبسي ×3");
});

test("qtyFromLine: يقرأ الكمية من سطر الفاتورة", () => {
  assert.equal(qtyFromLine("WIDGET ALPHA 3 5.00 15.00"), 3);
  assert.equal(qtyFromLine("شاي أخضر 2 4.50 9.00"), 2);
  assert.equal(qtyFromLine("Product: Test cable", "Qty: 4"), 4);
  assert.equal(qtyFromLine("المنتج: قلم", "الكمية: 6"), 6);
  assert.equal(qtyFromLine("2 x Test Burger 30.00"), 2);
  assert.equal(qtyFromLine("Test Burger 30.00"), null);
});

test("parseBill: فاتورة وهمية فيها كميات، والإجمالي يطابق", () => {
  const b = parseBill("TEST CAFE\nDate: 05-12-2026\nTEST COFFEE 3 5.00 15.00\nTEST CAKE 1 20.00 20.00\nTEST WATER 4 1.50 6.00\nVAT 15% 6.15\nTotal Paid 47.15");
  assert.equal(b.amount, 47.15);
  assert.equal(b.tax, 6.15);
  assert.deepEqual(b.products.map((p) => [p.price, qtyOf(p)]), [["15.00", 3], ["20.00", 1], ["6.00", 4]]);
  assert.equal(b.products[1].qty, undefined);
  const sum = b.products.reduce((s, p) => s + Number(p.price), 0) + (b.tax ?? 0);
  assert.equal(Math.round(sum * 100), 4715);
});
