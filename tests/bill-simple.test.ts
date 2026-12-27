import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBill } from "../src/lib/billParse.ts";
import { eraseLines, runPixels } from "../src/lib/pixels.ts";

const receipt = (total: string, extra = "") => `AL WAHA MARKET\nSimplified Tax Invoice\nInvoice No: INV-20451\nDate: 2026-12-20\nFresh Milk 2L 11.50\nBrown Bread 6.75\nBasmati Rice 5kg 54.50\n${extra}Total: ${total} SAR`;

test("إيصال «اسم وسعر» تُقرأ أصنافه إذا ساوى مجموعها الإجمالي", () => {
  const r = parseBill(receipt("72.75"), "", true);
  assert.deepEqual(r.products.map((p) => [p.name, p.price]), [["Fresh Milk 2L", "11.50"], ["Brown Bread", "6.75"], ["Basmati Rice 5kg", "54.50"]]);
  assert.equal(r.amount, 72.75);
});
test("إذا لم يطابق المجموع لا نخمّن أصنافًا", () => {
  assert.equal(parseBill(receipt("82.75"), "", true).products.length, 0);
  assert.equal(parseBill(receipt("72.75", "Cash 100.00\nChange 27.25\n"), "", true).products.length, 3);
});
test("رقم الفاتورة واسم المنشأة من فاتورة ضريبية عربية", () => {
  const text = "سلة\nsalla\nفاتورة ضريبية 1763551#\nشركة منصة سلة للاتصالات وتقنية المعلومات ( شخص واحد)\nالرقم الضريبي : 310461435700003";
  const r = parseBill(text);
  assert.equal(parseBill(text, "", true).invoiceNumber, null); // من صورة: لا نخمّن
  assert.equal(r.invoiceNumber, "1763551");
  assert.equal(r.vendor, "شركة منصة سلة للاتصالات وتقنية المعلومات");
});
test("مسح خطوط الجدول يبقي الحروف القصيرة", () => {
  const W = 100, H = 20, d = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let x = 0; x < W; x++) d[(5 * W + x) * 4] = 0;       // خط كامل
  for (let x = 40; x < 44; x++) d[(12 * W + x) * 4] = 0;    // حرف
  eraseLines(d, W, H);
  assert.equal(d[(5 * W + 50) * 4], 255);
  assert.equal(d[(12 * W + 41) * 4], 0);
  assert.equal(runPixels({ id: 1, kind: "qr", buffer: d.buffer, width: W, height: H }).text, null);
});
