import { test } from "node:test";
import assert from "node:assert/strict";
import { billsCsv, billsPrintHtml } from "../src/lib/billExport.ts";
import type { Bill } from "../src/lib/bills.ts";

const bill = (o: Partial<Bill>): Bill => ({ id: "2026-AB", vendor: "سلة", ref: "1", date: "2026-12-01", amount: "1150.77", currency: "SAR", folder: "", notes: "", products: [], filename: "", updated: 1, ...o });

test("CSV بالعربي ومهرّب", () => {
  const csv = billsCsv([bill({ vendor: 'متجر "النور", الرياض', products: [{ name: "شاحن", serial: "", until: "2027-06-01" }, { name: "كيبل", serial: "", until: "2026-01-01" }] })], "2026-12-17");
  assert.ok(csv.startsWith("\uFEFFرقم الأرشيف,المتجر"));
  assert.ok(csv.includes('"متجر ""النور"", الرياض"'));
  assert.ok(csv.includes("شاحن | كيبل"));
  assert.ok(csv.includes("2027-06-01"));
});
test("منع حقن المعادلات", () => {
  const csv = billsCsv([bill({ vendor: "=HYPERLINK(1)", amount: "-5" })], "2026-12-17");
  assert.ok(csv.includes("'=HYPERLINK(1)"));
  assert.ok(csv.includes(",-5,"));
});
test("صفحة الطباعة تهرّب النص وتجمع حسب العملة", () => {
  const html = billsPrintHtml([bill({ vendor: "<b>x</b>" }), bill({ amount: "100", currency: "USD" }), bill({ amount: "9.23" })], "2026-12-17");
  assert.ok(html.includes("&lt;b&gt;x&lt;/b&gt;"));
  assert.ok(html.includes("1,160 SAR"));
  assert.ok(html.includes("100 USD"));
  assert.ok(html.includes("عدد الفواتير: 3"));
});
