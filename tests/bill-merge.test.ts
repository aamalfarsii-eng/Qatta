import { test } from "node:test";
import assert from "node:assert/strict";
import { conflictCopy, conflictId, mergeBills } from "../src/lib/billMerge.ts";
import type { Bill } from "../src/lib/bills.ts";
import { mergeBundles } from "../src/lib/merge.ts";
import { createEventBundle, createItem } from "../src/lib/factory.ts";

const base: Bill = { id: "2026-AAAAAAA", vendor: "متجر", ref: "1", date: "2026-12-01", amount: "100", currency: "SAR", folder: "", notes: "", products: [], filename: "a.pdf", hash: "h1", updated: 10 };

test("تعديلان على حقلين مختلفين يبقيان معًا مهما كانت ساعة الجهاز", () => {
  const mine = { ...base, amount: "120", updated: 5000 }, theirs = { ...base, notes: "ضمان", updated: 11 };
  const m = mergeBills(base, mine, theirs);
  assert.deepEqual([m.bill.amount, m.bill.notes, m.loser, m.bill.updated], ["120", "ضمان", null, 5001]);
});

test("نفس الحقل: الأحدث في الأصل والآخر نسخة مستقلة، والنتيجة نفسها من الجهازين", () => {
  const a = { ...base, amount: "120", updated: 50 }, b = { ...base, amount: "130", updated: 90 };
  const x = mergeBills(base, a, b), y = mergeBills(base, b, a);
  assert.deepEqual(x.bill, y.bill);
  assert.equal(x.bill.amount, "130");
  assert.deepEqual([x.loser, y.loser], ["mine", "theirs"]);
  assert.deepEqual(conflictCopy(a), conflictCopy({ ...a }));
  assert.match(conflictId(a.id, a.updated), /^\d{4}-[A-Z0-9]{7}$/);
  assert.notEqual(conflictId(a.id, 50), conflictId(a.id, 51));
});

test("المرفق يتبع من غيّره، ورقم الورقة لا يُعد تعارضًا", () => {
  const m = mergeBills(base, { ...base, paper: "009", vendor: "متجر ٢", updated: 20 }, { ...base, paper: "003", filename: "b.pdf", hash: "h2", updated: 15 });
  assert.deepEqual([m.file, m.bill.filename, m.bill.vendor, m.bill.paper, m.loser], ["theirs", "b.pdf", "متجر ٢", "009", null]);
});

test("حفظ ثانٍ أثناء الدمج يعتمد ما أُرسل أساسًا، فلا يمسح ما أضافه غيري", () => {
  const start = createEventBundle({ id: "u", displayName: "أ", phoneNormalized: "+966500000001" } as Parameters<typeof createEventBundle>[0], { name: "رحلة", type: "trip", baseCurrency: "SAR" });
  const item = (title: string) => createItem(start.event, { title, categoryKey: start.categories[0].key, plannedAmount: 1, status: "planned" });
  const sent = { ...start, items: [...start.items, item("أول")] };
  const server = { ...start, items: [...start.items, item("من غيري")] };
  const merged = mergeBundles(start, sent, server).bundle;
  const next = { ...sent, items: [...sent.items, item("ثانٍ")] };
  const titles = (b: typeof start) => b.items.map((i) => i.title).sort();
  assert.deepEqual(titles(mergeBundles(sent, next, merged).bundle), ["أول", "ثانٍ", "من غيري"].sort());
});
