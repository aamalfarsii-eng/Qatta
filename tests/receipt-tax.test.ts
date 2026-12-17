import { test } from "node:test";
import assert from "node:assert/strict";
import { isTaxLine, splitTax, spreadTax, taxFromLines } from "../src/lib/receiptTax.ts";
import { parseBill } from "../src/lib/billParse.ts";

// كل البيانات هنا وهمية للاختبار
test("isTaxLine: يعرف سطر الضريبة ويتجاهل رقمها وإجمالي شامل الضريبة", () => {
  for (const t of ["ضريبة القيمة المضافة 15%", "الضريبة", "VAT 15%", "Tax", "Total VAT", "ض.ق.م"]) assert.equal(isTaxLine(t), true, t);
  for (const t of ["VAT No", "الرقم الضريبي", "Total incl. VAT", "Total after VAT", "VAT Summary", "شامل الضريبة", "Taxi ride", "شاحن سريع", ""]) assert.equal(isTaxLine(t), false, t);
});

test("splitTax: يطلع الضريبة من الأصناف وما يحسبها مرتين", () => {
  const products = [
    { name: "قلم", price: "50.00" },
    { name: "دفتر", price: "36.96" },
    { name: "ضريبة القيمة المضافة", printed: "VAT 15%", price: "13.04" },
  ];
  const a = splitTax(products, null);
  assert.deepEqual(a.products.map((p) => p.name), ["قلم", "دفتر"]);
  assert.equal(a.tax, 13.04);
  // لو القارئ أعطى ضريبة صريحة نعتمدها ولا نجمع عليها سطر الضريبة
  const b = splitTax(products, 13.04);
  assert.equal(b.tax, 13.04);
  assert.equal(splitTax([{ name: "قلم", price: "10" }], null).tax, null);
});

test("spreadTax: يوزع الضريبة بالنسبة والمجموع يطابق المدفوع", () => {
  const all = spreadTax([50, 36.96], 13.04, 86.96);
  assert.equal(Math.round(all.reduce((s, n) => s + n, 0) * 100), 10000);
  const one = spreadTax([50], 13.04, 86.96);
  assert.equal(one[0], 57.5);
  // بدون ضريبة ترجع كما هي
  assert.deepEqual(spreadTax([10, 20], null, 30), [10, 20]);
  // عملة بثلاث منازل
  const kwd = spreadTax([1.111, 2.222], 0.167, 3.333, "KWD");
  assert.equal(Math.round(kwd.reduce((s, n) => s + n, 0) * 1000), 3500);
  // ين بدون كسور
  const jpy = spreadTax([333, 333, 334], 100, 1000, "JPY");
  assert.equal(jpy.reduce((s, n) => s + n, 0), 1100);
  assert.ok(jpy.every((n) => Number.isInteger(n)));
});

test("taxFromLines: يلقى مبلغ الضريبة ويتجاهل النسبة", () => {
  assert.equal(taxFromLines(["Subtotal 86.96", "VAT 15% 13.04", "Total 100.00"]), 13.04);
  assert.equal(taxFromLines(["ضريبة القيمة المضافة 15% 13.04"]), 13.04);
  assert.equal(taxFromLines(["Total incl. VAT 100.00"]), null);
  assert.equal(taxFromLines(["VAT 13.04", "VAT 12.00"]), null);
});

test("parseBill: الضريبة ما تطلع صنف، وتطلع تحت الإجمالي", () => {
  const b = parseBill("TEST STORE\nDate: 01-12-2026\nWIDGET ALPHA 1 50.00 50.00\nWIDGET BETA 1 36.96 36.96\nضريبة القيمة المضافة 15% 13.04\nTotal Paid 100.00");
  assert.equal(b.amount, 100);
  assert.equal(b.tax, 13.04);
  assert.ok(b.products.every((p) => !/ضريبة|vat/i.test(p.name)), JSON.stringify(b.products));
  assert.equal(b.products.length, 2);
});

test("خمس فواتير وهمية: كل وحدة تنقرأ لحالها بإجماليها وضريبتها", () => {
  const bills = [1, 2, 3, 4, 5].map((n) => {
    const net = (n * 20).toFixed(2), tax = (n * 3).toFixed(2), total = (n * 23).toFixed(2);
    return parseBill(`STORE ${n}\nDate: 0${n}-12-2026\nITEM NUMBER${n} 1 ${net} ${net}\nVAT 15% ${tax}\nTotal Paid ${total}`);
  });
  assert.deepEqual(bills.map((b) => b.amount), [23, 46, 69, 92, 115]);
  assert.deepEqual(bills.map((b) => b.tax), [3, 6, 9, 12, 15]);
  assert.ok(bills.every((b) => b.products.every((p) => !/vat/i.test(p.name))));
});

test("C3: الأسعار تشمل الضريبة فلا تُضاف مرة ثانية (115 تبقى 115)", async () => {
  const { taxPlacement } = await import("../src/lib/receiptTax.ts");
  assert.equal(taxPlacement(115, 15, 115, "SAR", 1), "included");
  assert.equal(taxPlacement(100, 15, 115, "SAR", 1), "excluded");
  assert.equal(taxPlacement(90, 15, 115, "SAR", 1), "unknown");
  assert.equal(taxPlacement(115, 15, null, "SAR", 1), "unknown");
  assert.equal(taxPlacement(33.33 * 3, 15, 115, "SAR", 3), "excluded");
  assert.equal(taxPlacement(114.99, 15, 115, "SAR", 3), "included");
  assert.equal(taxPlacement(10.000, 1.5, 11.5, "KWD", 1), "excluded");
});

test("inclusivePrices: items always end at the invoice total with tax", async () => {
  const { inclusivePrices } = await import("../src/lib/receiptTax.ts");
  // أسعار قبل الضريبة 100 + 15 = 115
  assert.deepEqual(inclusivePrices([60, 40], 115, 15), [69, 46]);
  // أسعار تشمل الضريبة أصلًا: لا تتغير
  assert.deepEqual(inclusivePrices([69, 46], 115, 15), [69, 46]);
  // الإجمالي غير واضح التوزيع: يبقى المجموع = الإجمالي
  const odd = inclusivePrices([33.33, 33.33, 33.33], 115, null);
  assert.equal(Math.round(odd.reduce((s, x) => s + x, 0) * 100), 11500);
  // بدون إجمالي: تُضاف الضريبة المقروءة
  assert.deepEqual(inclusivePrices([100], null, 15), [115]);
  // الإجمالي أقل من الأسطر (خصم): لا نغيّر الأسعار
  assert.deepEqual(inclusivePrices([100, 50], 140, 0), [100, 50]);
});

test("inclusivePrices: zero-rated lines (Salla invoice) do not take VAT", async () => {
  const { inclusivePrices } = await import("../src/lib/receiptTax.ts");
  // فاتورة سلة: سطر النقل الدولي 0%، والباقي 15%. الإجمالي 1150.77 والضريبة 141.10
  assert.deepEqual(inclusivePrices([69, 72, 782.58, 86.09], 1150.77, 141.1), [69, 82.8, 899.97, 99]);
  // إذا قرأ الأسعار شاملة أصلًا: لا تتغير
  assert.deepEqual(inclusivePrices([69, 82.8, 899.97, 99], 1150.77, 141.1), [69, 82.8, 899.97, 99]);
});
