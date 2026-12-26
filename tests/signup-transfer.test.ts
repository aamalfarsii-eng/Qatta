import test from "node:test";
import assert from "node:assert/strict";
import type { EventBundle, Profile } from "../src/types/budget.ts";
import { createEventBundle, createItem, createParticipant } from "../src/lib/factory.ts";
import { signupBundle, transferBundle } from "../src/lib/signupBundle.ts";

const person = (id: string): Profile => ({ id, phoneNormalized: "", displayName: id, createdAt: "2026-01-01T00:00:00Z" });
function draft() {
  const me = person("guest"), b = createEventBundle(me, { name: "رحلة", type: "trip", baseCurrency: "SAR", budgetMode: "top_down", totalBudget: 100 });
  const friend = createParticipant(b.event.id, { displayName: "سارة" });
  b.participants.push(friend);
  b.items = ["عشاء", "وقود"].map((title) => createItem(b.event, { title, categoryKey: b.categories[0].key, plannedAmount: 50, actualAmount: 50, status: "paid", paidByParticipantId: b.participants[0].id, excludedParticipantIds: title === "عشاء" ? [friend.id] : [] }));
  b.tasks = [{ id: "t1", eventId: b.event.id } as never, { id: "t2", eventId: b.event.id } as never];
  return signupBundle({ version: 1, currentProfileId: "guest", profiles: [me], bundles: { [b.event.id]: b } }, b.event.id, person("account"), "token")!;
}
/** خادم يحفظ على مراحل مثل السحابة وينقطع بعد عدد منها */
function server(start: EventBundle | null = null) {
  const s = { row: start, stopAfter: 99 };
  const store = {
    getBundle: async () => structuredClone(s.row),
    saveBundle: async (b: EventBundle) => {
      const steps = [
        () => { s.row = { ...(s.row ?? { participants: [], categories: [], items: [], settlements: [], tasks: [] }), event: b.event } as EventBundle; },
        () => { s.row!.participants = b.participants; s.row!.categories = b.categories; },
        () => { s.row!.items = b.items.map((i) => ({ ...i, excludedParticipantIds: [] })); },
        () => { s.row!.items = b.items; s.row!.settlements = b.settlements; },
      ];
      for (const [i, f] of steps.entries()) { if (i >= s.stopAfter) throw new TypeError("Failed to fetch"); f(); }
    },
    saveTask: async (t: never) => { if (s.stopAfter < 99) throw new TypeError("Failed to fetch"); s.row!.tasks = [...(s.row!.tasks ?? []), t]; return t; },
  };
  return { s, store };
}

test("النقل بعد التسجيل: انقطاعه في أي مرحلة يكتمل بإعادة المحاولة دون نقص أو تكرار", async () => {
  for (const stop of [0, 1, 2, 3, 4]) {
    const copy = draft(), { s, store } = server();
    s.stopAfter = stop;
    await assert.rejects(transferBundle(store, copy));
    await assert.rejects(transferBundle(store, copy));
    s.stopAfter = 99;
    assert.equal(await transferBundle(store, copy), true);
    assert.deepEqual(s.row!.participants, copy.participants); assert.deepEqual(s.row!.items, copy.items);
    assert.deepEqual(s.row!.categories, copy.categories); assert.deepEqual(s.row!.tasks!.map((t) => t.id), ["t1", "t2"]);
    assert.equal(s.row!.event.ownerId, "account"); assert.equal(s.row!.participants[0].profileId, "account");
  }
});

test("ما عدّله المستخدم على النسخة الناقصة يبقى، وحدث غيره لا يُمس", async () => {
  const copy = draft(), partial = { ...structuredClone(copy), items: [{ ...copy.items[1], title: "بنزين" }], tasks: [] };
  const { s, store } = server(partial);
  assert.equal(await transferBundle(store, copy), true);
  assert.deepEqual(s.row!.items.map((i) => i.title), ["بنزين", "عشاء"]);
  const other = server({ ...copy, event: { ...copy.event, ownerId: "someone" } }), before = structuredClone(other.s.row);
  assert.equal(await transferBundle(other.store, copy), false);
  assert.deepEqual(other.s.row, before);
});
