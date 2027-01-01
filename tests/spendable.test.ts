import { test } from "node:test";
import assert from "node:assert/strict";
import { createEventBundle, createItem } from "../src/lib/factory.ts";
import { plannerRoom, spendable } from "../src/lib/accounting.ts";

test("spendable: رحلة أبها النموذجية", () => {
  const me = { id: "me", phoneNormalized: "", displayName: "أنا", createdAt: "2027-01-01T00:00:00Z" };
  const b = createEventBundle(me, { name: "أبها", type: "trip", baseCurrency: "SAR", startDate: "2027-01-15", endDate: "2027-01-18", budgetMode: "top_down", totalBudget: 6000, contingencyPercent: 10 });
  const k = b.categories[0].key;
  const pid = b.participants[0].id;
  b.items = [
    createItem(b.event, { title: "طيران", categoryKey: k, plannedAmount: 2100, actualAmount: 1980, status: "paid", paidByParticipantId: pid }),
    createItem(b.event, { title: "شاليه", categoryKey: k, plannedAmount: 2400, actualAmount: 2550, status: "paid", paidByParticipantId: pid }),
    createItem(b.event, { title: "عشاء", categoryKey: k, plannedAmount: 300, actualAmount: 240, status: "paid", paidByParticipantId: pid }),
    createItem(b.event, { title: "حلى", categoryKey: k, plannedAmount: 60, actualAmount: 60, status: "paid", paidByParticipantId: pid }),
    createItem(b.event, { title: "تلفريك", categoryKey: k, plannedAmount: 450, actualAmount: null, status: "planned" }),
  ];
  const s = spendable(b);
  assert.equal(s.budget, 6000);
  assert.equal(s.reserve, 600);
  assert.equal(s.paid, 4830);
  assert.equal(s.unpaidPlanned, 450);
  assert.equal(s.savings, 30);
  assert.equal(s.unspent, 1770);
  // نفس «المتاح لبنود جديدة»: 6000 − خطة البنود 5310
  assert.equal(s.reserved, 5310);
  assert.equal(s.available, 690);
  assert.equal(s.available, plannerRoom(b));
});
