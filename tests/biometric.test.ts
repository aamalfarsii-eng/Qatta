import { test } from "node:test";
import assert from "node:assert/strict";
import { forgetUnlock, markUnlocked, unlockedThisRun } from "../src/lib/biometric.ts";

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };

test("التشغيل الجديد يطلب البصمة", () => {
  assert.equal(unlockedThisRun(store()), false);
});

test("بعد البصمة ما يطلبها مرة ثانية في نفس التشغيل (رجوع من تطبيق ثاني أو إعادة تحميل)", () => {
  const s = store();
  markUnlocked(s);
  assert.equal(unlockedThisRun(s), true);
});

test("الخروج من الحساب يرجّع طلب البصمة", () => {
  const s = store();
  markUnlocked(s);
  forgetUnlock(s);
  assert.equal(unlockedThisRun(s), false);
});
