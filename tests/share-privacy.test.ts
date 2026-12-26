import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createEventBundle } from "../src/lib/factory.ts";
import { toPublicBundle } from "../src/lib/privacy.ts";

test("النسخة العامة من الحدث لا تحمل رقم جوال ولا بصمته", async () => {
  const b = createEventBundle({ id: "u1", displayName: "أ", phoneNormalized: "+966500000001" } as never, { type: "trip", name: "اختبار", baseCurrency: "SAR" } as never);
  assert.ok(b.participants.some((p) => p.phoneNormalized));
  const text = JSON.stringify(await toPublicBundle(b));
  assert.doesNotMatch(text, /500000001|phoneHash|phoneMasked/);
});

test("دالة رابط المشاركة في الخادم لا ترجع بصمة أو جزءًا من الرقم", () => {
  for (const f of ["supabase/schema.sql", "supabase/migrations/202612260003_share_without_phones.sql"]) {
    const sql = readFileSync(f, "utf8");
    assert.doesNotMatch(sql, /phone_hash|phone_masked/, f);
    assert.match(sql, /to_jsonb\(p\) - 'phone_normalized'/, f);
  }
});
