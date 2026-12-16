import { test } from "node:test";
import assert from "node:assert/strict";
import { computeBalances, computeTransfers } from "../src/lib/accounting.ts";
import { createEventBundle, createItem, createParticipant } from "../src/lib/factory.ts";
import {
  activeParticipants,
  addMonths,
  carryInto,
  closeMonth,
  mergeMonthView,
  monthView,
  monthsOf,
  recurringSuggestions,
  removeFromMonth,
  reopenMonth,
  setWeightFrom,
  startNextMonth,
  weightIn,
} from "../src/lib/monthly.ts";
import type { EventBundle, Profile } from "../src/types/budget.ts";

const owner: Profile = { id: "u1", phoneNormalized: "+966501111111", displayName: "أحمد", createdAt: "" };
const JAN = new Date(2027, 0, 15);

/** استراحة بين ثلاثة: أحمد دفع إيجار يناير 3000 */
function rest(): EventBundle {
  const b = createEventBundle(owner, { name: "الاستراحة", type: "monthly" });
  b.event.months = [{ key: "2027-01", status: "open", closedAt: null, closedBy: null }];
  const [a] = b.participants;
  b.participants.push(createParticipant(b.event.id, { displayName: "خالد" }), createParticipant(b.event.id, { displayName: "سعد" }));
  b.items.push(
    createItem(b.event, { title: "إيجار", categoryKey: "lodging", plannedAmount: 3000, actualAmount: 3000, paidByParticipantId: a.id, monthKey: "2027-01", recurring: true }),
    createItem(b.event, { title: "كهرباء", categoryKey: "supplies", plannedAmount: 300, monthKey: "2027-01", recurring: true }),
    createItem(b.event, { title: "عشاء", categoryKey: "food", plannedAmount: 150, monthKey: "2027-01" }),
  );
  return b;
}

test("month keys roll over the year", () => {
  assert.equal(addMonths("2026-12", 1), "2027-01");
  assert.equal(addMonths("2027-01", -1), "2026-12");
  assert.equal(addMonths("2027-03", 12), "2028-03");
});

test("new monthly event starts with this month and no contingency", () => {
  const b = createEventBundle(owner, { name: "سكن", type: "monthly" });
  assert.equal(b.event.months?.length, 1);
  assert.equal(b.event.contingencyPercent, 0);
});

test("starting a month carries people and suggests recurring items only", () => {
  const b = rest();
  const picks = recurringSuggestions(b, JAN);
  assert.deepEqual(picks.map((p) => p.item.title), ["إيجار", "كهرباء"]);
  const { bundle: next, key } = startNextMonth(b, picks, JAN);
  assert.equal(key, "2027-02");
  assert.deepEqual(monthsOf(next, JAN).map((m) => m.key), ["2027-01", "2027-02"]);
  const feb = next.items.filter((i) => i.monthKey === "2027-02");
  assert.equal(feb.length, 2);
  assert.ok(feb.every((i) => i.actualAmount === null && i.paidByParticipantId === null && i.status === "planned"));
  assert.equal(feb.find((i) => i.title === "إيجار")?.plannedAmount, 3000);
  assert.equal(activeParticipants(next, "2027-02").length, 3);
});

test("unpaid balance of January carries into February", () => {
  const { bundle: b } = startNextMonth(rest(), [], JAN);
  const [a, k, s] = b.participants;
  const carry = carryInto(b, "2027-02", JAN);
  assert.equal(carry[a.id], 2000);
  assert.equal(carry[k.id], -1000);
  assert.equal(carry[s.id], -1000);
  // February alone has no items, yet the transfers still settle January
  const feb = monthView(b, "2027-02", JAN);
  assert.equal(feb.items.length, 0);
  const t = computeTransfers(feb);
  assert.equal(t.length, 2);
  assert.ok(t.every((x) => x.toParticipantId === a.id && x.amount === 1000));
});

test("settling in January leaves nothing to carry", () => {
  const b = rest();
  const jan = monthView(b, "2027-01", JAN);
  const settlements = computeTransfers(jan).map((t, n) => ({ id: `s${n}`, eventId: b.event.id, ...t, completedAt: "", monthKey: "2027-01" }));
  const settled = mergeMonthView(b, { ...jan, settlements }, "2027-01", JAN);
  const { bundle: next } = startNextMonth(settled, [], JAN);
  assert.deepEqual(carryInto(next, "2027-02", JAN), {});
});

test("removing someone from February keeps January intact", () => {
  const { bundle: b } = startNextMonth(rest(), recurringSuggestions(rest(), JAN), JAN);
  const s = b.participants[2];
  const out = removeFromMonth(b, s.id, "2027-02", JAN);
  assert.equal(out.participants.length, 3, "kept for history");
  assert.equal(out.participants[2].activeTo, "2027-01");
  assert.equal(activeParticipants(out, "2027-02").length, 2);
  // January balances unchanged
  const before = computeBalances(monthView(b, "2027-01", JAN)).map((x) => x.net);
  const after = computeBalances(monthView(out, "2027-01", JAN)).map((x) => x.net);
  assert.deepEqual(after, before);
  // Saad still owes January's 1000 and shows in February with weight 0
  const feb = monthView(out, "2027-02", JAN);
  const saad = feb.participants.find((p) => p.id === s.id);
  assert.equal(saad?.weight, 0);
  assert.equal(computeBalances(feb).find((x) => x.participantId === s.id)?.net, -1000);
});

test("someone added in February is not charged for January", () => {
  const { bundle: b } = startNextMonth(rest(), [], JAN);
  const n = createParticipant(b.event.id, { displayName: "نايف", activeFrom: "2027-02" });
  const withN = { ...b, participants: [...b.participants, n] };
  assert.equal(carryInto(withN, "2027-02", JAN)[n.id], undefined);
  assert.equal(activeParticipants(withN, "2027-01").length, 3);
  // removing him in his first month deletes him entirely
  assert.equal(removeFromMonth(withN, n.id, "2027-02", JAN).participants.length, 3);
});

test("merging a month view only touches that month", () => {
  const { bundle: b } = startNextMonth(rest(), recurringSuggestions(rest(), JAN), JAN);
  const feb = monthView(b, "2027-02", JAN);
  const edited = { ...feb, items: feb.items.filter((i) => i.title !== "كهرباء") };
  const merged = mergeMonthView(b, edited, "2027-02", JAN);
  assert.equal(merged.items.filter((i) => i.monthKey === "2027-01").length, 3);
  assert.equal(merged.items.filter((i) => i.monthKey === "2027-02").length, 1);
  assert.equal(merged.carry, undefined, "carry is never saved");
});

test("closing and reopening records who and when", () => {
  const closed = closeMonth(rest(), "2027-01", "أحمد", JAN);
  assert.equal(monthsOf(closed, JAN)[0].status, "closed");
  const reopened = reopenMonth(closed, "2027-01", "خالد", JAN);
  const m = monthsOf(reopened, JAN)[0];
  assert.equal(m.status, "open");
  assert.equal(m.reopenedBy, "خالد");
  assert.ok(m.reopenedAt);
});

test("changing a share from a month keeps earlier months as they were", () => {
  const b = rest();
  const { bundle: two } = startNextMonth(b, recurringSuggestions(b, JAN), JAN);
  const khalid = two.participants[1];
  const janBefore = computeBalances(monthView(two, "2027-01", JAN)).find((x) => x.participantId === khalid.id)?.owed;

  two.items = two.items.map((i) => (i.monthKey === "2027-02" ? { ...i, actualAmount: i.plannedAmount, status: "paid" as const, paidByParticipantId: two.participants[0].id } : i));
  const changed = setWeightFrom(two, khalid.id, "2027-02", 2);
  const k = changed.participants[1];
  assert.equal(weightIn(k, "2027-01"), 1);
  assert.equal(weightIn(k, "2027-02"), 2);
  assert.equal(weightIn(k, "2027-05"), 2);
  assert.equal(k.weight, 2);

  // يناير ما تغيّر
  const janAfter = computeBalances(monthView(changed, "2027-01", JAN)).find((x) => x.participantId === khalid.id)?.owed;
  assert.equal(janAfter, janBefore);
  // فبراير بحصتين من أربع: إيجار 3000 + كهرباء 300
  const feb = computeBalances(monthView(changed, "2027-02", JAN)).find((x) => x.participantId === khalid.id);
  assert.equal(feb?.owed, 1650);
  assert.equal(activeParticipants(changed, "2027-02")[1].weight, 2);
  assert.equal(activeParticipants(changed, "2027-01")[1].weight, 1);

  // الرجوع لنفس الحصة يمسح السجل
  const back = setWeightFrom(changed, khalid.id, "2027-02", 1);
  assert.equal(back.participants[1].weightHistory, null);
  assert.equal(back.participants[1].weight, 1);
});

test("new shared fund defaults to bills and electricity", () => {
  const b = createEventBundle(owner, { name: "الاستراحة", type: "monthly" });
  assert.equal(b.categories[0].key, "supplies");
  assert.equal(b.categories[0].name, "فواتير وكهرباء");
});

test("shared fund: everyone pays the organizer, extra stays as credit", () => {
  const b = createEventBundle(owner, { name: "جيران", type: "monthly" });
  b.event.months = [{ key: "2027-01", status: "open", closedAt: null, closedBy: null }];
  const [a] = b.participants;
  const others = ["بي", "رب", "ااا", "رؤرب"].map((n) => createParticipant(b.event.id, { displayName: n }));
  b.participants.push(...others);
  b.items.push(createItem(b.event, { title: "كهربا", categoryKey: "supplies", plannedAmount: 1500, actualAmount: 1500, paidByParticipantId: a.id, monthKey: "2027-01" }));
  // «ااا» حوّل أكثر من حصته
  b.settlements.push({ id: "s1", eventId: b.event.id, fromParticipantId: others[2].id, toParticipantId: a.id, amount: 7000, completedAt: "", monthKey: "2027-01" });
  const view = monthView(b, "2027-01", JAN);
  const t = computeTransfers(view);
  assert.ok(t.every((x) => x.toParticipantId === a.id));
  assert.deepEqual(t.map((x) => x.amount), [300, 300, 300]);
  assert.ok(!t.some((x) => x.fromParticipantId === others[2].id));
});

import {buildWhatsAppSummary} from "../src/lib/whatsapp.ts";
test("An orphan payment blocks closing, carry settlement and misleading shared summaries",()=>{
 const b=rest();
 const payer=b.items[0].paidByParticipantId;
 b.items[0].paidByParticipantId="removed";
 assert.equal(closeMonth(b,"2027-01","owner",JAN),b);
 const next=monthView(b,"2027-02",JAN);
 assert.equal(next.carryIssues?.length,1);
 assert.deepEqual(computeTransfers(next),[]);
 for(const opts of [{},{participantId:b.participants[0].id}]){
  const text=buildWhatsAppSummary(next,opts);
  assert.match(text,/التسوية معلّقة/);
  assert.doesNotMatch(text,/مصفّاة|المستحق عليك/);
 }
 b.items[0].paidByParticipantId=payer;
 assert.equal(monthView(b,"2027-02",JAN).carryIssues,undefined);
 assert.equal(closeMonth(b,"2027-01","owner",JAN).event.months?.[0].status,"closed");
});
