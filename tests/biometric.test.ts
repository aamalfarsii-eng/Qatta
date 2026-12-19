import { test } from "node:test";
import assert from "node:assert/strict";
import { BIO_GRACE_MS, shouldRelock } from "../src/lib/biometric.ts";

test("لا يقفل لو ما طلع من التطبيق", () => {
  assert.equal(shouldRelock(null, 1_000_000), false);
});

test("لا يقفل لو رجع قبل دقيقة", () => {
  assert.equal(shouldRelock(1_000_000, 1_000_000 + BIO_GRACE_MS - 1), false);
});

test("يقفل لو رجع بعد دقيقة أو أكثر", () => {
  assert.equal(shouldRelock(1_000_000, 1_000_000 + BIO_GRACE_MS), true);
});
