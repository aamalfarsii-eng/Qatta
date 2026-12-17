import { test } from "node:test";
import assert from "node:assert/strict";
import { pathIndexable, siteIndexable } from "../src/lib/seo.ts";

test("الفهرسة مطفأة افتراضيًا", () => {
  assert.equal(siteIndexable({}), false);
  assert.equal(pathIndexable("/", {}), false);
});

test("رمز الوصول يمنع الفهرسة حتى مع التفعيل", () => {
  assert.equal(siteIndexable({ SITE_INDEXABLE: "1", APP_ACCESS_CODE: "x" }), false);
});

test("عند التفعيل تُفهرس الصفحات العامة فقط", () => {
  const env = { SITE_INDEXABLE: "1" };
  assert.equal(pathIndexable("/", env), true);
  assert.equal(pathIndexable("/privacy/", env), true);
  assert.equal(pathIndexable("/terms", env), true);
  assert.equal(pathIndexable("/share/abcdef123", env), false);
  assert.equal(pathIndexable("/unlock", env), false);
  assert.equal(pathIndexable("/api/quote", env), false);
});
