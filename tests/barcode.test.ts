import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanBarcode, pickBarcodes, validGtin } from "../src/lib/barcode.ts";

test("رقم التحقق لـ EAN-13 وEAN-8 وUPC-A", () => {
  assert.equal(validGtin("6281007000012"), false);
  assert.equal(validGtin("4006381333931"), true);
  assert.equal(validGtin("96385074"), true);
  assert.equal(validGtin("036000291452"), true);
  assert.equal(validGtin("036000291453"), false);
  assert.equal(validGtin("123"), false);
});

test("تنظيف الباركود: أرقام عربية ومسافات وشرطات", () => {
  assert.equal(cleanBarcode(" ٤٠٠٦٣٨١ ٣٣٣٩٣١ "), "4006381333931");
  assert.equal(cleanBarcode("4006-381-333931"), "4006381333931");
  assert.equal(cleanBarcode("ABC-12"), "ABC-12");
});

test("اختيار النتائج: الصحيح أولًا، والرقمي الخاطئ يُستبعد، بلا تكرار", () => {
  assert.deepEqual(pickBarcodes(["SN-77", "4006381333931", "4006381333931", "4006381333932"]), ["4006381333931", "SN-77"]);
  assert.deepEqual(pickBarcodes([]), []);
});
