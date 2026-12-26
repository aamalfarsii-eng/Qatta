import { test } from "node:test";
import assert from "node:assert/strict";
import { createEventBundle, createItem } from "../src/lib/factory.ts";
import { claimNumberIn, claimPayments, contractTotals, progressClaim } from "../src/lib/contract.ts";
import { changeState, changesOf, contractOf, readChange, writeChange } from "../src/lib/changeOrders.ts";
import { firstLoginError, loginErrors } from "../src/lib/loginErrors.ts";
import { itemSplitIssue } from "../src/lib/accounting.ts";
import { recurringSuggestions, removeFromMonth, startNextMonth } from "../src/lib/monthly.ts";
import { closeTransfersOf, requestIssue, reopenIssue } from "../src/lib/plan.ts";
import type { PlanBundle } from "../src/types/plan.ts";

const owner = { id: "u1", displayName: "أحمد", phoneNormalized: "+966500000001" } as Parameters<typeof createEventBundle>[0];

function project() {
  const b = createEventBundle(owner, { name: "بيت", type: "project", baseCurrency: "SAR" });
  b.event.phases = [{ id: "p1", title: "الأساس", status: "active" }, { id: "p2", title: "الهيكل", status: "pending" }];
  const key = b.categories[0].key;
  b.items = [["p1", 40000], ["p2", 60000]].map(([phaseId, plannedAmount]) => ({ ...createItem(b.event, { title: "بند " + phaseId, categoryKey: key, phaseId: phaseId as string, plannedAmount: plannedAmount as number, actualAmount: null, status: "planned" }), contractId: "c" }));
  return b;
}
const contract = { id: "c", title: "عقد", contractor: "البناء", amount: 100000, phase: null };

test("دفعة المستخلص لا تزيد ميزانية العقد، والمستخلص التالي لا يطالب بها مرة ثانية", () => {
  const b = project();
  const first = progressClaim(b, contract, { p1: 100, p2: 50 }, 10);
  assert.equal(first.net, 63000);
  const { items, payments } = claimPayments(b, contract, { ...first, retentionPercent: 10 });
  assert.deepEqual(payments.map((p) => [p.phaseId, p.amount]), [["p1", 36000], ["p2", 27000]]);
  b.items = [...items, ...payments.map((p) => ({ ...createItem(b.event, { title: "عقد · مستخلص رقم 1 · " + p.title, categoryKey: b.categories[0].key, phaseId: p.phaseId, plannedAmount: p.amount, status: "planned" }), contractId: "c" }))];
  assert.equal(contractTotals(b, contract).planned, 100000);
  assert.equal(contractTotals(b, contract).unallocated, 0);
  assert.equal(progressClaim(b, contract, { p1: 100, p2: 50 }, 10).net, 0);
  assert.equal(progressClaim(b, contract, { p1: 100, p2: 100 }, 10).net, 27000);
});

test("المرحلة المدفوعة بزيادة تُنقص الصافي ومجموع الدفعات يساويه بالضبط", () => {
  const b = project();
  b.items[0] = { ...b.items[0], actualAmount: 30000 };
  const r = progressClaim(b, contract, { p1: 50, p2: 33.33 }, 7);
  const { payments } = claimPayments(b, contract, { ...r, retentionPercent: 7 });
  assert.equal(payments.length, 1);
  assert.equal(payments.reduce((s, p) => s + Math.round(p.amount * 100), 0), Math.round(r.net * 100));
});

test("رقم المستخلص يُعرف من العنوان بأي لغة", () => {
  assert.equal(claimNumberIn("عقد · مستخلص رقم 3"), 3);
  assert.equal(claimNumberIn("Contract · Progress claim #12 · Roof"), 12);
  assert.equal(claimNumberIn("دفعة أولى"), null);
});

test("أمر التغيير يُحسب على عقد واحد وبعد الموافقة فقط", () => {
  const c1 = { id: "a", kind: "contract", title: "هيكل", contractor: "مؤسسة البناء", amount: 100, body: "" };
  const c2 = { ...c1, id: "b", title: "تشطيب" };
  const change = { id: "x", kind: "proof", title: "عمل إضافي · سور", contractor: "موسسة البناء", amount: 20, body: "سبب التغيير —\nالعقد المرتبط —\nحالة الموافقة —" };
  assert.equal(contractOf(change, [c1, change])?.id, "a");
  assert.equal(contractOf(change, [c1, c2, change]), null);
  const linked = { ...change, body: writeChange(change.body, "contract", "تشطيب") };
  assert.equal(readChange(linked.body, "contract"), "تشطيب");
  assert.equal(changeState(linked.body), "بانتظار الموافقة");
  assert.deepEqual(changesOf(c2, [c1, c2, linked]).approved, []);
  const ok = { ...linked, body: writeChange(linked.body, "state", "معتمد") };
  assert.equal(changesOf(c2, [c1, c2, ok]).approved.length, 1);
  assert.equal(changesOf(c1, [c1, c2, ok]).approved.length, 0);
  assert.match(writeChange("Reason for the change:\nApproval status:", "state", "معتمد"), /Approval status — معتمد/);
  // اسم فيه $ لا يُفسر كنمط استبدال
  assert.equal(readChange(writeChange(change.body, "contract", "عقد $& 1"), "contract"), "عقد $& 1");
});

test("التسجيل الفارغ يعرض الأخطاء الثلاثة معًا", () => {
  const e = loginErrors("signup", { name: " ", phone: "", country: "966", password: "" }, 6);
  assert.deepEqual(Object.keys(e), ["name", "phone", "password"]);
  assert.equal(firstLoginError(e), "name");
  assert.deepEqual(Object.keys(loginErrors("signin", { name: "", phone: "0501234567", country: "966", password: "" }, 6)), ["password"]);
  assert.deepEqual(loginErrors("signup", { name: "أ", phone: "0501234567", country: "966", password: "123456" }, 6), {});
});

test("البند المتكرر بعدة دافعين أو بمبالغ محددة يبدأ شهره الجديد صالحًا", () => {
  const today = new Date(2027, 0, 15);
  const b = createEventBundle(owner, { name: "شقة", type: "monthly", baseCurrency: "SAR", participants: [{ name: "سارة" }] });
  b.event.months = [{ key: "2027-01", status: "open", closedAt: null, closedBy: null }];
  const [p, q] = b.participants;
  const base = { ...createItem(b.event, { title: "كهرباء", categoryKey: b.categories[0].key, plannedAmount: 300, actualAmount: 300, status: "paid" }), monthKey: "2027-01", recurring: true };
  b.items = [
    { ...base, payers: [{ participantId: p.id, amount: 100 }, { participantId: q.id, amount: 200 }], splitRule: { mode: "amount", shares: { [p.id]: 100, [q.id]: 200 } } },
    { ...base, id: "refund", actualAmount: -50 },
  ];
  const picks = recurringSuggestions(b, today);
  assert.equal(picks.length, 1);
  const next = startNextMonth(b, [{ ...picks[0], amount: 100.01 }], today);
  const copy = next.bundle.items.find((i) => i.monthKey === "2027-02")!;
  assert.equal(copy.payers, null);
  assert.equal(itemSplitIssue({ ...copy, actualAmount: 100.01, paidByParticipantId: p.id }, b.participants), null);
});

test("من دفع مع غيره في شهر سابق لا يُحذف سجله", () => {
  const today = new Date(2027, 1, 15);
  const b = createEventBundle(owner, { name: "شقة", type: "monthly", baseCurrency: "SAR", participants: [{ name: "سارة" }] });
  b.event.months = [{ key: "2027-01", status: "closed", closedAt: null, closedBy: null }, { key: "2027-02", status: "open", closedAt: null, closedBy: null }];
  const [p, q] = b.participants;
  b.items = [{ ...createItem(b.event, { title: "نت", categoryKey: b.categories[0].key, plannedAmount: 200, actualAmount: 200, status: "paid" }), monthKey: "2027-01", payers: [{ participantId: p.id, amount: 100 }, { participantId: q.id, amount: 100 }], excludedParticipantIds: [q.id] }];
  assert.ok(removeFromMonth(b, q.id, "2027-02", today).participants.some((x) => x.id === q.id));
});

test("الخزينة: لا موافقة فوق الرصيد، ولا إعادة فتح تجعلها سالبة أو تغيّر شهرًا تاليًا مقفلًا", () => {
  const tr = (o: object) => ({ id: Math.random().toString(36), householdId: "h", status: "done", amount: 100, suggested: null, note: null, monthKey: null, createdAt: "", ...o });
  const plan = {
    household: { id: "h", settings: {} }, members: [], lines: [], hidden: [], activity: [],
    pockets: [{ id: "t", kind: "treasury", ownerId: null }],
    months: [{ key: "2027-01", status: "closed" }],
    transfers: [tr({ fromKind: "month", fromRef: "2027-01", toKind: "pocket", toRef: "t", reason: "close", monthKey: "2027-01" })],
  } as unknown as PlanBundle;
  const ask = tr({ fromKind: "pocket", fromRef: "t", toKind: "month", toRef: "2027-01", status: "requested", reason: "withdraw" }) as PlanBundle["transfers"][number];
  assert.equal(requestIssue(plan, ask, 0), "amount");
  assert.equal(requestIssue(plan, ask, 100.01), "balance");
  assert.equal(requestIssue(plan, ask, 100), "closed");
  assert.equal(requestIssue(plan, { ...ask, toKind: "external", toRef: null }, 100), null);
  assert.equal(reopenIssue(plan, "2027-01"), null);
  const spent = { ...plan, transfers: [...plan.transfers, tr({ fromKind: "pocket", fromRef: "t", toKind: "external", toRef: null, amount: 40, reason: "withdraw" }) as typeof ask] };
  assert.equal(reopenIssue(spent, "2027-01"), "treasury");
  const rolled = { ...plan, months: [...plan.months, { ...plan.months[0], key: "2027-02" }], transfers: [tr({ fromKind: "month", fromRef: "2027-01", toKind: "month", toRef: "2027-02", reason: "rollover", monthKey: "2027-01" }) as typeof ask] };
  assert.equal(reopenIssue(rolled, "2027-01"), "next");
  assert.equal(closeTransfersOf(rolled, "2027-01").length, 1);
});
