import { test } from "node:test";
import assert from "node:assert/strict";
import { createEventBundle, createItem, createParticipant } from "../src/lib/factory.ts";
import { buildRecap } from "../src/lib/recap.ts";
import type { Profile } from "../src/types/budget.ts";

const owner: Profile = { id: "u1", phoneNormalized: "+966501111111", displayName: "محمد", createdAt: "" };

test("ملخص الرحلة: المجموع وأكبر قسم وأكبر بند ومن دفع أكثر", () => {
  const b = createEventBundle(owner, { name: "سويسرا", type: "trip", contingencyPercent: 0, startDate: "2026-07-01", endDate: "2026-07-05" });
  const a = b.participants[0];
  const s = createParticipant(b.event.id, { displayName: "سارة", weight: 1 });
  const f = createParticipant(b.event.id, { displayName: "فهد", weight: 2 });
  b.participants.push(s, f);
  b.items.push(
    createItem(b.event, { title: "طيران", categoryKey: "transport", plannedAmount: 4000, actualAmount: 4400, paidByParticipantId: a.id }),
    createItem(b.event, { title: "فندق", categoryKey: "lodging", currency: "EUR", exchangeRate: 4, plannedAmount: 500, actualAmount: 450, paidByParticipantId: s.id }),
    createItem(b.event, { title: "عشاء", categoryKey: "food", plannedAmount: 300, actualAmount: 400, paidByParticipantId: f.id }),
  );
  const r = buildRecap(b)!;
  assert.equal(r.total, 6600);
  assert.equal(r.days, 5);
  assert.equal(r.perDay, 1320);
  assert.equal(r.perShare, 1650);
  assert.equal(r.people, 3);
  assert.deepEqual(r.top && { key: r.top.key, percent: r.top.percent }, { key: "transport", percent: 67 });
  assert.deepEqual(r.biggest, { title: "طيران", amount: 4400 });
  assert.equal(r.payer?.name, "محمد");
  assert.ok(r.transfers <= r.naiveTransfers);
});

test("حدث بدون مصروف فعلي ما له ملخص", () => {
  const b = createEventBundle(owner, { name: "فاضي", type: "party" });
  assert.equal(buildRecap(b), null);
});
