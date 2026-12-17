import { test } from "node:test";
import assert from "node:assert/strict";
import { appManifest } from "../src/lib/manifestData.ts";

test("ملف التثبيت بالعربي يبقى كما هو", () => {
  const m = appManifest("ar");
  assert.equal(m.short_name, "حسبة");
  assert.equal(m.dir, "rtl");
  assert.equal(m.lang, "ar");
});

test("ملف التثبيت بالإنجليزي: اسم واتجاه ولغة، ونفس الأيقونات والبداية", () => {
  const ar = appManifest("ar");
  const en = appManifest("en");
  assert.equal(en.short_name, "Hasba");
  assert.equal(en.dir, "ltr");
  assert.equal(en.lang, "en");
  assert.doesNotMatch(en.name + en.description, /[\u0600-\u06FF]/);
  assert.deepEqual(en.icons, ar.icons);
  assert.equal(en.start_url, ar.start_url);
  assert.equal(en.theme_color, ar.theme_color);
});
