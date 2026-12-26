import { test } from "node:test";
import assert from "node:assert/strict";
import { claimActions, nextClaimNumber, parseSnapshot, toClaim } from "../src/lib/claims.ts";
import { claimNow } from "../src/lib/contract.ts";
import { changeNeedsOwner } from "../src/lib/changeOrders.ts";
import { createEventBundle, createItem } from "../src/lib/factory.ts";
import type { EventBundle } from "../src/types/budget.ts";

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

const project = (paid: number): EventBundle => {
  const b = createEventBundle({ id: "u1", displayName: "أ", phoneNormalized: "+966500000001" } as never, { type: "project", name: "اختبار", baseCurrency: "SAR" } as never);
  b.event.phases = [];
  const it = (o: object) => ({ ...createItem(b.event, { title: "الأساسات", contractId: "k1", plannedAmount: 1000, status: "planned" } as never), ...o });
  b.items = [it(paid ? { plannedAmount: 1000 - paid } : {}), ...(paid ? [it({ title: "عقد · مستخلص رقم 2", plannedAmount: paid })] : [])];
  return b;
};
const contract = { id: "k1", title: "عقد", amount: 1000, phase: null };

test("مسودة قديمة بعد مستخلص مدفوع لا تطالب بنفس العمل مرتين", () => {
  const old = { rows: [{ phaseId: null, title: "", planned: 1000, percent: 50, earned: 500, paid: 0 }], retentionPercent: 10 };
  assert.equal(claimNow(project(0), contract, old).net, 450);
  assert.equal(claimNow(project(450), contract, old).net, 0);
  // نسبة أعلى في المسودة: يُرفع الفرق فقط
  assert.equal(claimNow(project(450), contract, { ...old, rows: [{ ...old.rows[0], percent: 80 }] }).net, 270);
});

test("اعتماد أمر التغيير وتعديل المعتمد يحتاج المالك", () => {
  const rec = (state: string, amount = 500, contractor = "أ") => ({ kind: "proof", title: "عمل إضافي · سور", body: `العقد المرتبط — عقد\nحالة الموافقة — ${state}`, amount, contractor });
  assert.equal(changeNeedsOwner(rec("بانتظار الموافقة"), null), false);
  assert.equal(changeNeedsOwner(rec("معتمد"), null), true);
  assert.equal(changeNeedsOwner(rec("معتمد"), rec("بانتظار الموافقة")), true);
  assert.equal(changeNeedsOwner(rec("معتمد"), rec("معتمد")), false);
  assert.equal(changeNeedsOwner(rec("معتمد", 900), rec("معتمد")), true);
  assert.equal(changeNeedsOwner(rec("مرفوض"), rec("معتمد")), false);
  assert.equal(changeNeedsOwner({ ...rec("معتمد"), kind: "contract" }, null), false);
});
