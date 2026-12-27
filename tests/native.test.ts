import { test } from "node:test";
import assert from "node:assert/strict";
import { inAppPath, safeFileName } from "../src/lib/native.ts";

test("رابط حسبة يرجع مساره داخل التطبيق", () => {
  assert.equal(inAppPath("https://qatta.allinlingo.com/share/abc?x=1#y", "qatta.allinlingo.com"), "/share/abc?x=1#y");
});

test("رابط موقع ثاني أو بدون https ما ينفتح داخل التطبيق", () => {
  assert.equal(inAppPath("https://evil.example/share/abc", "qatta.allinlingo.com"), null);
  assert.equal(inAppPath("http://qatta.allinlingo.com/", "qatta.allinlingo.com"), null);
  assert.equal(inAppPath("not a url", "qatta.allinlingo.com"), null);
});

test("اسم الملف يشيل الرموز الممنوعة ويبقى العربي", () => {
  assert.equal(safeFileName('تقرير: رحلة/دبي*2026?.xlsx'), "تقرير- رحلة-دبي-2026-.xlsx");
  assert.equal(safeFileName("   "), "hasba");
});

test("روابط الدومين القديم تفتح داخل التطبيق بعد الانتقال", () => {
  assert.equal(inAppPath("https://qatta.allinlingo.com/share/abc", "gethisba.com"), "/share/abc");
  assert.equal(inAppPath("https://gethisba.com/?event=1", "gethisba.com"), "/?event=1");
});
