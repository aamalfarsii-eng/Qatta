import { test } from "node:test";
import assert from "node:assert/strict";
import { claimActions, nextClaimNumber, parseSnapshot, toClaim } from "../src/lib/claims.ts";

const snap = { v: 1, number: 2, rows: [{ phaseId: "p1", title: "الهيكل", planned: 1000, percent: 50, earned: 500, paid: 0 }], retentionPercent: 10, earned: 500, retention: 50, paid: 0, net: 450 };

test("المستخلص المحفوظ يُقرأ من السجل", () => {
  const c = toClaim({ id: "c1", contract_id: "k1", title: "مستخلص رقم 2", claim_status: "approved", body: JSON.stringify(snap), amount: "450", decided_by_name: "المالك", decided_at: "2026-12-17T10:00:00Z", updated_at: "x" });
  assert.equal(c.status, "approved");
  assert.equal(c.net, 450);
  assert.equal(c.snapshot?.rows[0].percent, 50);
  assert.equal(c.decidedByName, "المالك");
});

test("محتوى تالف أو حالة غريبة لا يكسر العرض", () => {
  assert.equal(parseSnapshot("{bad"), null);
  assert.equal(parseSnapshot(JSON.stringify({ v: 2 })), null);
  const c = toClaim({ id: "c1", contract_id: "k1", title: "x", claim_status: "hacked", body: "", amount: null });
  assert.equal(c.status, "draft");
  assert.equal(c.net, 0);
});

test("رقم المستخلص التالي", () => {
  assert.equal(nextClaimNumber([]), 1);
  assert.equal(nextClaimNumber([], 2), 3);
  assert.equal(nextClaimNumber([toClaim({ id: "a", body: JSON.stringify(snap), claim_status: "draft" })], 0), 3);
});

test("الصلاحيات حسب الحالة: الاعتماد للمالك بعد الرفع، والمعتمد مقفل", () => {
  assert.deepEqual(claimActions({ status: "draft" }, false), { edit: true, submit: true, decide: false, reopen: false, pay: false });
  assert.equal(claimActions({ status: "submitted" }, false).decide, false);
  assert.equal(claimActions({ status: "submitted" }, true).decide, true);
  assert.deepEqual(claimActions({ status: "approved" }, true), { edit: false, submit: false, decide: false, reopen: false, pay: true });
  assert.equal(claimActions({ status: "rejected" }, false).reopen, true);
});
