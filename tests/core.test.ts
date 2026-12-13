import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeBalances,
  computeCategoryBreakdown,
  computeItemSplits,
  computeMilestones,
  computeTotals,
  computeTransfers,
  participantSummary,
  simplifyDebts,
  splitCentsByWeight,
  toggleExclusion,
} from "../src/lib/accounting.ts";
import { createEventBundle, createItem, createParticipant } from "../src/lib/factory.ts";
import { formatPhoneDisplay, isValidPhone, normalizePhone } from "../src/lib/phone.ts";
import { parseExpenseText } from "../src/lib/parseExpense.ts";
import { generateScenarios } from "../src/lib/planner.ts";
import type { EventBundle, Profile } from "../src/types/budget.ts";

const owner: Profile = { id: "u1", phoneNormalized: "+966501111111", displayName: "محمد", createdAt: "" };

function sampleBundle(): EventBundle {
  const b = createEventBundle(owner, { name: "سويسرا", type: "trip", contingencyPercent: 10 });
  const a = b.participants[0];
  const s = createParticipant(b.event.id, { displayName: "سارة", weight: 1 });
  const f = createParticipant(b.event.id, { displayName: "عائلة فهد", weight: 2 });
  b.participants.push(s, f);
  b.items.push(
    createItem(b.event, { title: "طيران", categoryKey: "transport", plannedAmount: 4000, actualAmount: 4400, paidByParticipantId: a.id }),
    createItem(b.event, { title: "فندق", categoryKey: "lodging", currency: "EUR", exchangeRate: 4, plannedAmount: 500, actualAmount: 450, paidByParticipantId: s.id }),
    createItem(b.event, { title: "عشاء", categoryKey: "food", plannedAmount: 300, actualAmount: 300, paidByParticipantId: f.id, excludedParticipantIds: [s.id] }),
  );
  return b;
}

// ---------- الجوال ----------

test("normalizePhone handles Arabic digits, spaces, local zero, 00 and +", () => {
  assert.equal(normalizePhone("٠٥٠ ١٢٣ ٤٥٦٧"), "+966501234567");
  assert.equal(normalizePhone("0501234567"), "+966501234567");
  assert.equal(normalizePhone("501234567"), "+966501234567");
  assert.equal(normalizePhone("966501234567"), "+966501234567");
  assert.equal(normalizePhone("00966501234567"), "+966501234567");
  assert.equal(normalizePhone("+966 0501234567"), "+966501234567");
  assert.equal(normalizePhone("+971 50 123 4567"), "+971501234567");
  assert.equal(normalizePhone("050-123-4567", "971"), "+971501234567");
  assert.equal(normalizePhone("abc"), null);
  assert.equal(normalizePhone("123"), null);
});

test("isValidPhone checks Saudi mobile format and country lengths", () => {
  assert.ok(isValidPhone("+966501234567"));
  assert.ok(!isValidPhone("+966112345678")); // أرضي
  assert.ok(!isValidPhone("+96650123456"));
  assert.ok(isValidPhone("+96550123456"));
  assert.equal(formatPhoneDisplay("+966501234567"), "+966 50 123 4567");
});

// ---------- الحصص ----------

test("splitCentsByWeight sums exactly and respects weights", () => {
  const r = splitCentsByWeight(10000, [
    { id: "a", weight: 1 },
    { id: "b", weight: 1 },
    { id: "c", weight: 1 },
  ]);
  assert.equal([...r.values()].reduce((x, y) => x + y, 0), 10000);
  assert.deepEqual([...r.values()].sort(), [3333, 3333, 3334]);
  const w = splitCentsByWeight(40000, [
    { id: "a", weight: 1 },
    { id: "f", weight: 3 },
  ]);
  assert.equal(w.get("a"), 10000);
  assert.equal(w.get("f"), 30000);
});

test("exclusion redistributes an item among the rest", () => {
  const b = sampleBundle();
  const dinner = b.items[2];
  const splits = computeItemSplits(dinner, b.participants);
  const sara = b.participants[1];
  assert.equal(splits.find((s) => s.participantId === sara.id)!.amountBase, 0);
  assert.equal(splits.reduce((a, s) => a + s.amountBase, 0), 300);
  assert.equal(splits.find((s) => s.participantId === b.participants[0].id)!.amountBase, 100); // 300 / (1+2)
  const back = toggleExclusion(dinner, sara.id);
  assert.equal(computeItemSplits(back, b.participants).find((s) => s.participantId === sara.id)!.amountBase, 75);
});

// ---------- الإجماليات والانحراف ----------

test("totals: bottom-up with contingency, currency conversion and variance", () => {
  const b = sampleBundle();
  const t = computeTotals(b);
  // مخطط: 4000 + 500*4 + 300 = 6300 ، احتياطي 10% = 630
  assert.equal(t.itemsPlanned, 6300);
  assert.equal(t.plannedWithContingency, 6930);
  // فعلي: 4400 + 450*4 + 300 = 6500
  assert.equal(t.actualTotal, 6500);
  assert.equal(t.variance, -430);
  assert.equal(t.variancePercent, -6.2);
  assert.equal(t.totalWeight, 4);
  assert.equal(t.perShareActual, 1625);
});

test("totals: top-down uses total budget as the plan", () => {
  const b = sampleBundle();
  b.event.budgetMode = "top_down";
  b.event.totalBudget = 15000;
  b.event.contingencyPercent = 15;
  const t = computeTotals(b);
  assert.equal(t.plannedBase, 15000);
  assert.equal(t.plannedWithContingency, 17250);
  assert.ok(t.variance < 0);
});

// ---------- القطة ----------

test("balances net to zero and transfers settle every balance", () => {
  const b = sampleBundle();
  const balances = computeBalances(b);
  assert.equal(Math.round(balances.reduce((a, x) => a + x.net, 0) * 100), 0);
  const transfers = computeTransfers(b);
  assert.ok(transfers.length <= balances.filter((x) => Math.abs(x.net) > 0.004).length - 1);
  const after = new Map(balances.map((x) => [x.participantId, Math.round(x.net * 100)]));
  for (const t of transfers) {
    after.set(t.fromParticipantId, after.get(t.fromParticipantId)! + Math.round(t.amount * 100));
    after.set(t.toParticipantId, after.get(t.toParticipantId)! - Math.round(t.amount * 100));
  }
  for (const v of after.values()) assert.equal(v, 0);
});

test("recorded settlements clear the debt", () => {
  const b = sampleBundle();
  for (const t of computeTransfers(b)) {
    b.settlements.push({ id: t.fromParticipantId + t.toParticipantId, eventId: b.event.id, fromParticipantId: t.fromParticipantId, toParticipantId: t.toParticipantId, amount: t.amount, completedAt: "" });
  }
  assert.equal(computeTransfers(b).length, 0);
  for (const bal of computeBalances(b)) assert.equal(bal.net, 0);
});

test("simplifyDebts prefers exact matches to minimise transfers", () => {
  const t = simplifyDebts([
    { participantId: "a", net: 100 },
    { participantId: "b", net: 50 },
    { participantId: "c", net: -50 },
    { participantId: "d", net: -100 },
  ]);
  assert.equal(t.length, 2);
  assert.deepEqual(
    t.map((x) => `${x.fromParticipantId}>${x.toParticipantId}:${x.amount}`).sort(),
    ["c>b:50", "d>a:100"],
  );
});

test("participantSummary includes contingency in the planned share", () => {
  const b = sampleBundle();
  const fahd = b.participants[2];
  const s = participantSummary(b, fahd.id)!;
  // مخطط: طيران 4000*2/4=2000 + فندق 2000*2/4=1000 + عشاء 300*2/3=200 = 3200 + احتياطي 630*2/4 = 315
  assert.equal(s.plannedShare, 3515);
  assert.equal(s.paid, 300);
});

// ---------- الدفعات ----------

test("milestones compute monthly installments until due date", () => {
  const b = sampleBundle();
  b.items.push(createItem(b.event, { title: "تذاكر حفلة", categoryKey: "activities", plannedAmount: 1200, dueDate: "2027-03-05" }));
  const m = computeMilestones(b, new Date("2026-12-05T10:00:00"));
  const tickets = m.find((x) => x.title === "تذاكر حفلة")!;
  assert.equal(tickets.monthsLeft, 3);
  assert.equal(tickets.monthlyInstallment, 400);
});

// ---------- المستخرج المحلي ----------

test("parses an Arabic bank SMS", () => {
  const r = parseExpenseText("شراء عبر نقاط البيع\nبطاقة: ****1234\nبمبلغ: 245.50 SAR\nلدى: STARBUCKS\nفي: 2026-12-01 14:22");
  assert.equal(r.amount, 245.5);
  assert.equal(r.currency, "SAR");
  assert.equal(r.date, "2026-12-01");
  assert.equal(r.categoryKey, "food");
  assert.equal(r.vendor, "Starbucks");
});

test("parses an English hotel booking with subtotal and VAT", () => {
  const r = parseExpenseText("Hotel Bellevue Geneva\nCheck-in: 12 Jul 2027\nSubtotal CHF 1,200.00\nVAT CHF 98.40\nGrand Total CHF 1,298.40");
  assert.equal(r.amount, 1298.4);
  assert.equal(r.currency, "CHF");
  assert.equal(r.date, "2027-07-12");
  assert.equal(r.categoryKey, "lodging");
});

// ---------- مساعد التخطيط ----------

test("planner scenarios are ordered by spend and sum exactly", () => {
  const s = generateScenarios({ availableBudget: 10000, days: 5, totalWeight: 4 });
  assert.deepEqual(s.map((x) => x.key), ["economy", "balanced", "comfort"]);
  assert.ok(s[0].total < s[1].total && s[1].total < s[2].total);
  for (const sc of s) assert.equal(Math.round(sc.lines.reduce((a, l) => a + l.amount, 0) * 100), Math.round(sc.total * 100));
  const skipped = generateScenarios({ availableBudget: 10000, days: 5, totalWeight: 4, skipCategories: ["transport"] });
  assert.ok(skipped.every((x) => x.lines.every((l) => l.categoryKey !== "transport")));
});

test("project reports custom expense groups and a budget remaining in its base currency", () => {
  const bundle = createEventBundle(owner, {
    name: "متجر منزلي",
    type: "project",
    budgetMode: "top_down",
    totalBudget: 5000,
    contingencyPercent: 0,
  });
  const key = "custom-stock" as const;
  bundle.categories.push({ id: "stock", eventId: bundle.event.id, key, name: "البضاعة", allocatedAmount: 3000 });
  bundle.items.push(createItem(bundle.event, {
    title: "دفعة المورد",
    categoryKey: key,
    currency: "USD",
    exchangeRate: 3.75,
    plannedAmount: 800,
    actualAmount: 600,
    paidByParticipantId: bundle.participants[0].id,
  }));
  const group = computeCategoryBreakdown(bundle).find((category) => category.key === key);
  assert.equal(group?.name, "البضاعة");
  assert.equal(group?.planned, 3000);
  assert.equal(group?.actual, 2250);
  assert.equal(computeTotals(bundle).remainingBudget, 2750);
});

test("الحدث الجديد: الاحتياطي صفر افتراضياً، والبنود تنضاف مع الإنشاء", () => {
  const b = createEventBundle(owner, { name: "زواج", type: "occasion", items: [{ title: "القاعة", plannedAmount: 20000 }, { title: " ", plannedAmount: 0 }] });
  assert.equal(b.event.contingencyPercent, 0);
  assert.equal(b.items.length, 1);
  assert.equal(b.items[0].title, "القاعة");
  assert.equal(b.items[0].plannedAmount, 20000);
  assert.equal(b.items[0].categoryKey, b.categories[0].key);
  const t = createEventBundle(owner, { name: "سفرة", type: "trip", budgetMode: "top_down", totalBudget: 15000 });
  assert.equal(t.event.contingencyPercent, 0);
  assert.equal(t.event.budgetMode, "top_down");
  assert.equal(t.event.totalBudget, 15000);
});

test("الحدث الجديد ياخذ المشاركين المضافين معه بدون تكرار صاحبه", () => {
  const b = createEventBundle(owner, {
    name: "جدة",
    type: "trip",
    participants: [
      { name: "خالد", phoneNormalized: "+966500000001" },
      { name: "", phoneNormalized: "+966500000001" },
      { name: "سارة" },
      { name: "  ", phoneNormalized: null },
      { name: "أنا", phoneNormalized: owner.phoneNormalized },
    ],
  });
  assert.deepEqual(b.participants.map((p) => p.displayName), [owner.displayName, "خالد", "سارة"]);
  assert.ok(b.participants.every((p) => p.eventId === b.event.id));
});
