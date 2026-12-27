import test from "node:test";
import assert from "node:assert/strict";
import { CODE_LIFE_MS, dropPending, readPending, savePending } from "../src/lib/pendingCode.ts";

test("رمز البريد المعلق يرجع لصاحبه وحده وحتى تنتهي صلاحيته", () => {
  const disk = new Map<string, string>();
  const store = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) };
  assert.equal(readPending("email-add", "u1", store, 0), null);
  savePending("email-add", "a@b.co", "u1", store, 0);
  assert.equal(readPending("email-add", "u1", store, CODE_LIFE_MS - 1), "a@b.co");
  assert.equal(readPending("email-add", "u1", store, CODE_LIFE_MS), null, "انتهت الصلاحية");
  assert.equal(readPending("email-add", "u2", store, 1), null, "حساب آخر");
  assert.equal(readPending("email-reset", "", store, 1), null);
  dropPending("email-add", store);
  assert.equal(readPending("email-add", "u1", store, 1), null);
  disk.set("qatta:pending:email-add", "{oops"); assert.equal(readPending("email-add", "u1", store, 1), null);
  assert.equal(readPending("email-add", "u1", null, 1), null);
});
