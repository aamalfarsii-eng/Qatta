import { test } from "node:test";
import assert from "node:assert/strict";
import { bestOf, chooseQuote, quoteGroups, quoteNotes, quoteNumber, quoteState, rawQuoteNotes, withQuoteNotes, writeQuote } from "../src/lib/quotes.ts";
import { canCancelSuggested, cancelSuggested, suggestedItems } from "../src/lib/suggested.ts";
import { contractWarranties } from "../src/lib/alerts.ts";
import { createEventBundle, createItem } from "../src/lib/factory.ts";
import { generateScenarios, scenarioToItems } from "../src/lib/planner.ts";
import { linkAdded, planItemsToExpenses, type TravelPlan } from "../src/lib/travelPlan.ts";
import type { Profile } from "../src/types/budget.ts";

const offer = (id: string, contractor: string, amount: number | null, body = "", title = "عرض سعر · أعمال الكهرباء", phase: string | null = null) => ({ id, kind: "proof", title, contractor, amount, body, phase });

test("حقول العرض تُكتب وتُقرأ ولا تمس ملاحظات المستخدم", () => {
  let b = "يشمل التمديدات\nوالأفياش";
  b = writeQuote(b, "days", 30);
  b = writeQuote(b, "warranty", 12);
  b = writeQuote(b, "days", 25);
  assert.equal(quoteNumber(b, "days"), 25);
  assert.equal(quoteNumber(b, "warranty"), 12);
  assert.equal(quoteNumber(b, "advance"), null);
  assert.equal(quoteNotes(b), "يشمل التمديدات\nوالأفياش");
  assert.equal(quoteNumber(writeQuote(b, "days", null), "days"), null);
  const typed = withQuoteNotes(b, "سطر جديد ");
  assert.equal(rawQuoteNotes(typed), "سطر جديد ");
  assert.equal(quoteNumber(typed, "days"), 25);
  assert.equal(quoteNumber(writeQuote(writeQuote("", "days", 0), "advance", 20), "days"), 0);
});

test("تُجمع العروض حسب العمل والمرحلة وترتب من الأقل", () => {
  const g = quoteGroups([
    offer("1", "أ", 900), offer("2", "ب", 700, "", "عرض سعر · اعمال  الكهرباء"),
    offer("3", "ج", 500, "", "عرض سعر · السباكة"), offer("4", "د", 600, "", undefined, "p1"),
    offer("5", "هـ", null), { ...offer("6", "و", 10), kind: "contract" },
  ]);
  assert.deepEqual(g.map((x) => x.offers.map((o) => o.id)), [["2", "1"], ["3"], ["4"]]);
});

test("الأفضل لا يُعلن عند التساوي أو عند نقص المقارنة", () => {
  const a = offer("1", "أ", 900, writeQuote("", "days", 20)), b = offer("2", "ب", 700, writeQuote("", "warranty", 12));
  assert.deepEqual(bestOf([a, b]), { price: 700, days: null, warranty: null });
  assert.deepEqual(bestOf([a, { ...a, id: "3" }]), { price: null, days: null, warranty: null });
});

test("اختيار عرض يعلّم البقية غير مختارة، ويمكن الرجوع عنه", () => {
  const list = [offer("1", "أ", 900, "ملاحظة"), offer("2", "ب", 700)];
  const after = chooseQuote(list, "1").map((x) => ({ ...x.offer, body: x.body }));
  assert.deepEqual(after.map((o) => quoteState(o.body)), ["مختار", "غير مختار"]);
  assert.equal(chooseQuote(after, "1").length, 0);
  const back = chooseQuote(after, null);
  assert.deepEqual(back.map((x) => x.body), ["ملاحظة", ""]);
});

const me: Profile = { id: "u", displayName: "أحمد", phone: null, phoneNormalized: "+966500000000" } as unknown as Profile;

test("إلغاء التوزيع لا يمس ما حُجز أو دُفع أو أُضيف يدويًا", () => {
  const b = createEventBundle(me, { name: "رحلة", type: "trip", baseCurrency: "SAR" } as Parameters<typeof createEventBundle>[1]);
  const rows = scenarioToItems(b.event, generateScenarios({ availableBudget: 1000, days: 2, totalWeight: 1 })[0]);
  const manual = createItem(b.event, { title: "يدوي", categoryKey: "food" });
  rows[0].status = "paid"; rows[0].actualAmount = 100;
  rows[1].status = "booked";
  const full = { ...b, items: [...rows, manual] };
  assert.equal(suggestedItems(full).length, rows.length);
  const r = cancelSuggested(full, full.items.map((i) => i.id));
  assert.equal(r.removed, rows.length - 2);
  assert.deepEqual(r.bundle.items.map((i) => i.id), [rows[0].id, rows[1].id, manual.id]);
  const linked = { ...full, event: { ...full.event, bookings: [{ itemId: rows[2].id }] as never } };
  assert.equal(canCancelSuggested(linked, rows[2]), false);
});

test("بند خطة السفر يرتبط ببنده في الميزانية حتى يمكن إلغاؤه", () => {
  const b = createEventBundle(me, { name: "رحلة", type: "trip", baseCurrency: "SAR" } as Parameters<typeof createEventBundle>[1]);
  const it = (id: string, amount: number) => ({ id, title: id, categoryKey: "food" as const, amount, place: null, sourceName: null, sourceUrl: null, note: null });
  const plan: TravelPlan = { summary: "", currency: "SAR", checkedOn: "2026-01-01", fixed: [it("f0", 5), it("f1", 0)], days: [{ day: 1, date: null, title: "", items: [it("d0", 7)] }], tips: [] };
  const rows = planItemsToExpenses(b.event, plan, ["d0", "f1", "f0"]);
  const links = linkAdded(plan, ["d0", "f1", "f0"], rows);
  assert.deepEqual(Object.keys(links).sort(), ["d0", "f0"]);
  assert.equal(rows.find((r) => r.id === links.d0)?.title, "d0");
  assert.equal(rows.find((r) => r.id === links.f0)?.title, "f0");
});

test("ضمانات العقود: القريبة فقط ومن المشاريع الحالية", () => {
  const row = (id: string, event_id: string, warranty: string | null) => ({ id, event_id, title: id, contractor: null, warranty });
  const list = contractWarranties([row("a", "p1", "2026-01-20"), row("b", "p1", "2026-01-01"), row("c", "old", "2026-01-05"), row("d", "p1", "2026-03-01"), row("e", "p1", null)], new Set(["p1"]), "2026-01-01");
  assert.deepEqual(list.map((w) => [w.id, w.days]), [["b", 0], ["a", 19]]);
});
