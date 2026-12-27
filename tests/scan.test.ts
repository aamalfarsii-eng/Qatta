import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyScan } from "../src/lib/scan.ts";
import { qrMatrix, inFinder } from "../src/lib/qr.ts";

function tlv(fields: [number, string][]): string {
  const bytes: number[] = [];
  for (const [tag, v] of fields) {
    const b = [...new TextEncoder().encode(v)];
    bytes.push(tag, b.length, ...b);
  }
  return btoa(String.fromCharCode(...bytes));
}

test("روابط حسبة تنفتح داخل التطبيق", () => {
  assert.deepEqual(classifyScan("https://qatta.allinlingo.com/share/abc123", "localhost:3000"), { kind: "link", path: "/share/abc123" });
  assert.deepEqual(classifyScan(" https://x.test/share/t#d=1 ", "x.test"), { kind: "link", path: "/share/t#d=1" });
});

test("روابط ثانية ونص عادي", () => {
  assert.equal(classifyScan("https://example.com/a", "x.test").kind, "url");
  assert.equal(classifyScan("http://qatta.allinlingo.com/share/a", "x.test").kind, "url");
  assert.deepEqual(classifyScan("مرحبا", "x.test"), { kind: "text", text: "مرحبا" });
});

test("رمز الفاتورة الضريبية", () => {
  const raw = tlv([[1, "مطعم البيك"], [2, "310122393500003"], [3, "2026-12-20T19:30:00Z"], [4, "57.50"], [5, "7.50"]]);
  const r = classifyScan(raw, "x.test");
  assert.equal(r.kind, "invoice");
  if (r.kind === "invoice") {
    assert.equal(r.invoice.seller, "مطعم البيك");
    assert.equal(r.invoice.total, 57.5);
    assert.equal(r.invoice.date, "2026-12-20");
  }
});

test("مصفوفة QR لرابط مشاركة", () => {
  const m = qrMatrix("https://qatta.allinlingo.com/share/AbCdEf123456");
  assert.ok(m);
  const n = m!.length;
  assert.ok(n >= 21 && (n - 17) % 4 === 0);
  assert.equal(m![0][0], true); // زاوية مربع التحديد
  assert.ok(inFinder(3, 3, n) && inFinder(3, n - 3, n) && !inFinder(n - 3, n - 3, n));
  assert.equal(qrMatrix("x".repeat(5000)), null);
});
