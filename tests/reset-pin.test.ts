import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// تعيين رمز جديد دون الحالي مسموح فقط بعد تأكيد برسالة لنفس الحساب وخلال المهلة
test("تعيين الرمز دون الحالي يمر بشرط التأكيد برسالة قبل أي تغيير", () => {
  const src = readFileSync(new URL("../src/lib/storage.ts", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("resetPassword: async"), src.indexOf("linkedPhone: async"));
  assert.ok(body.indexOf("provedBySms()") > 0 && body.indexOf("provedBySms()") < body.indexOf("updateUser"));
  assert.match(src, /p\.user === \(await this\.uid\(\)\)/);
  assert.match(src, /async signOut\(\): Promise<void> \{\s+this\.smsProof = null;/);
});
