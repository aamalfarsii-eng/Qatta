import { test } from "node:test";
import assert from "node:assert/strict";
import { t, translate, dateLocale } from "../src/lib/i18n.ts";
import { EN } from "../src/lib/i18n-en.ts";
import { currencySymbol, formatDate } from "../src/lib/format.ts";

test("العربية تبقى كما هي", () => {
  assert.equal(t("حفظ", undefined, "ar"), "حفظ");
  assert.equal(translate("حفظ", "ar"), null);
});

test("الإنجليزية من القاموس مع الحفاظ على المسافات", () => {
  assert.equal(translate("حفظ", "en"), "Save");
  assert.equal(translate("  حفظ ", "en"), "  Save ");
  assert.equal(translate("نص بلا ترجمة أبدًا", "en"), null);
  assert.equal(translate("Save", "en"), null);
  assert.equal(translate("1,500", "en"), null);
});

test("الأنماط: الأرقام والجمع", () => {
  assert.equal(translate("3 أيام", "en"), "3 days");
  assert.equal(translate("1 يوم", "en"), "1 day");
  assert.equal(translate("بعد 5 أيام", "en"), "in 5 days");
  assert.equal(translate("2 فواتير", "en"), "2 bills");
  assert.equal(translate("نسخة من رحلة جدة", "en"), "Copy of رحلة جدة");
});

test("t يعبّي المتغيرات ويرجع للعربي إن غابت الترجمة", () => {
  assert.equal(t("مرحبا {name}", { name: "سارة" }, "ar"), "مرحبا سارة");
  assert.equal(t("نص بلا ترجمة {n}", { n: 2 }, "en"), "نص بلا ترجمة 2");
});

test("كل ترجمة غير فارغة وبلا حروف عربية إلا ما يُقصد", () => {
  for (const [ar, en] of Object.entries(EN)) {
    assert.ok(en.trim() || ar.trim() === "", ar);
    if (!/«حذف»|رحلة/.test(en)) assert.ok(!/[\u0600-\u06FF]/.test(en.replace(/اللغة/, "")), `${ar} → ${en}`);
  }
});

test("بدون متصفح: التنسيق عربي كما كان", () => {
  assert.equal(currencySymbol("SAR"), "ر.س");
  assert.equal(dateLocale("en"), "en-GB");
  assert.match(formatDate("2026-12-24"), /2026/);
});

test("علامات الترقيم العربية وحدها تتحول", () => {
  assert.equal(translate("، 31 Dec 2026", "en"), ", 31 Dec 2026");
});

import { hijriLabel } from "../src/lib/format.ts";
test("الهجري الموافق", () => {
  assert.match(hijriLabel("2026-12-17", "ar"), /1448/);
  assert.match(hijriLabel("2026-12-17", "en"), /1448/);
  assert.equal(hijriLabel("", "ar"), "");
  assert.equal(hijriLabel("bad", "ar"), "");
});
