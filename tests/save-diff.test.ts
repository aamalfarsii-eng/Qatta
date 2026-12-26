import { test } from "node:test";
import assert from "node:assert/strict";
import { createEventBundle, createItem } from "../src/lib/factory.ts";
import { mergeBundles, saveDiff } from "../src/lib/merge.ts";

const base = createEventBundle({ id: "u1", displayName: "أ", phoneNormalized: "+966500000001" } as never, { type: "trip", name: "اختبار", baseCurrency: "SAR" } as never);
const item = (title: string) => createItem(base.event, { title, plannedAmount: 10 } as never);
const [x, y] = [item("قديم"), item("آخر")];
base.items = [x, y];

test("الحفظ يكتب الجديد وحده ولا يحذف ما لم يقرأه", () => {
  const mine = { ...base, items: [...base.items, item("جديد")] };
  const d = saveDiff(mine, base, base);
  assert.deepEqual(d.items.write.map((i) => i.title), ["جديد"]);
  assert.deepEqual(d.items.remove, []);
  assert.deepEqual(d.participants, { write: [], remove: [] });
});

test("ما أزلته أنا يُحذف، والمعدّل يُكتب، واستبعاد مشارك تعديل", () => {
  const mine = { ...base, items: [{ ...x, excludedParticipantIds: ["p"] }] };
  const d = saveDiff(mine, base, base);
  assert.deepEqual(d.items.write.map((i) => i.id), [x.id]);
  assert.deepEqual(d.items.remove, [y.id]);
});

test("بعد دمج نسخة الخادم: بند غيري باقٍ وحذفي يصل", () => {
  const theirs = { ...base, items: [...base.items, item("من جهاز آخر")] };
  const { bundle } = mergeBundles(base, { ...base, items: [x] }, theirs);
  const d = saveDiff(bundle, theirs, theirs);
  assert.deepEqual(d.items.write, []);
  assert.deepEqual(d.items.remove, [y.id]);
});

test("بلا نسخة معروفة: يُكتب كل شيء ولا يُحذف شيء", () => {
  const d = saveDiff(base, null, null);
  assert.equal(d.items.write.length, 2);
  assert.deepEqual(d.items.remove, []);
});
