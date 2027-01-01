import { test } from "node:test";
import assert from "node:assert/strict";
import { createEventBundle, createItem, createParticipant } from "../src/lib/factory.ts";
import { computeBalances } from "../src/lib/accounting.ts";
import { paidBy } from "../src/lib/paidBy.ts";

const me = { id: "11111111-1111-4111-8111-111111111111", displayName: "أحمد", phoneNormalized: "+966500000001", createdAt: "2026-01-01T00:00:00Z" };

test("تفصيل ما دفعه كل مشارك يطابق رصيده: دافعون متعددون وعملة أجنبية واسترجاع ودخل وبند ناقص", () => {
  const b = createEventBundle(me, { name: "محل", type: "project", baseCurrency: "SAR", running: true });
  const a = b.participants[0].id;
  const other = createParticipant(b.event.id, { displayName: "ماجد" });
  b.participants.push(other);
  const row = (title: string, amount: number, more = {}) => ({ ...createItem(b.event, { title, categoryKey: "supplies", plannedAmount: amount, actualAmount: amount, status: "paid", paidByParticipantId: a, dueDate: "2026-12-01" }), ...more });
  b.items = [
    row("كهرباء", 300.25),
    row("أجهزة", 100, { currency: "USD", exchangeRate: 3.75, categoryKey: "transport" }),
    row("عشاء", 100, { payers: [{ participantId: a, amount: 33.33 }, { participantId: other.id, amount: 66.67 }] }),
    row("مرتجع", -50),
    row("ناقص", 80, { payers: [{ participantId: a, amount: 10 }] }),
    row("لم يُدفع", 500, { actualAmount: null }),
  ];
  b.income = [row("مبيعات", 1000)];
  b.settlements = [{ id: "s1", eventId: b.event.id, fromParticipantId: other.id, toParticipantId: a, amount: 20, completedAt: "2026-12-05T00:00:00Z" }];

  for (const bal of computeBalances(b)) assert.equal(paidBy(b, bal.participantId).total, bal.paid);
  const mine = paidBy(b, a);
  const lines = mine.groups.flatMap((g) => g.lines);
  const of = (t: string) => lines.find((l) => l.title === t);
  assert.equal(of("أجهزة")?.amount, 375);
  assert.deepEqual([of("عشاء")?.amount, of("عشاء")?.whole], [33.33, 100]);
  assert.equal(of("مرتجع")?.amount, -50);
  assert.equal(of("ناقص")?.invalid, true);
  assert.equal(of("لم يُدفع"), undefined);
  assert.deepEqual([of("مبيعات")?.amount, of("مبيعات")?.income], [-1000, true]);
  assert.deepEqual(mine.transfers.map((t) => [t.other, t.out, t.amount]), [["ماجد", false, 20]]);
  assert.equal(paidBy(b, other.id).transfers[0].out, true);
});
