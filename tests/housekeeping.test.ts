import { test } from "node:test";
import assert from "node:assert/strict";
import { PROTECTED_KEYS, staleKeys } from "../src/lib/housekeeping.ts";

test("never removes real data, settings, sign-in or share choices", () => {
  const keys = [...PROTECTED_KEYS, "sb-dccp-auth-token", "qatta:share:abc123:me", "other-site-key"];
  assert.deepEqual(staleKeys(keys), []);
  assert.deepEqual(staleKeys(keys, { householdIds: [] }), []);
});

test("removes seen-marks only for households the user left, and only when the list is known", () => {
  const keys = ["qatta-plan-seen-h1", "qatta-plan-seen-h2"];
  assert.deepEqual(staleKeys(keys), []);
  assert.deepEqual(staleKeys(keys, { householdIds: ["h1"] }), ["qatta-plan-seen-h2"]);
});

test("removes leftover app keys the app no longer uses", () => {
  assert.deepEqual(staleKeys(["qatta-old-draft", "qatta:v0:cache", "qatta:v1:db"]), ["qatta-old-draft", "qatta:v0:cache"]);
});

test("housekeeping never removes the login session", async () => {
  const { staleKeys } = await import("../src/lib/housekeeping.ts");
  assert.deepEqual(staleKeys(["qatta-auth", "qatta-auth-code-verifier", "qatta-auth-user", "qatta:old"]), ["qatta:old"]);
});

test("التنظيف لا يمسح بيانات التجربة ولا حدود رسائل SMS", () => {
  assert.deepEqual(staleKeys(["qatta:demo:db", "qatta:otp:+966500000000", "qatta-fx-cache"]), []);
});

test("التنظيف لا يمسح اللغة ولا إعدادات التنبيهات ولا التعديلات المنتظرة دون اتصال", () => {
  assert.deepEqual(staleKeys(["qatta:lang", "qatta:alert-prefs", "qatta:outbox", "qatta:outbox:u1", "qatta:old"]), ["qatta:old"]);
});
