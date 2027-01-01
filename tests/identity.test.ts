import { test } from "node:test";
import assert from "node:assert/strict";
import { isStill, makeSurface, splash, stepSurface, remainLevel, waterLevel } from "../src/lib/water.ts";
import { amountDraft, padAmount, padPress, startQuickAdd, takeQuickAdd } from "../src/lib/quickAdd.ts";

test("لوحة الأرقام: نقطة واحدة وبلا أصفار زائدة، وتقبل الأرقام العربية", () => {
  const type = (keys: string) => [...keys].reduce((v, k) => padPress(v, k), "");
  assert.equal(type("0045"), "45");
  assert.equal(type(".5"), "0.5");
  assert.equal(type("12.3.4"), "12.34");
  assert.equal(type("1.23456"), "1.234");
  assert.equal(padPress("", "٢٤٥٫٥"), "245.5");
  assert.equal(padPress("", "abc"), "");
  assert.equal(padAmount("245.5"), 245.5);
  for (const v of ["", "0", "0.", "."]) assert.equal(padAmount(v), null);
});

test("مبلغ اللوحة: مدفوع بعد بداية الحدث، ومخطط قبلها", () => {
  const today = "2026-12-30";
  assert.deepEqual(amountDraft({ startDate: "2026-12-01" }, 90, today), { plannedAmount: 90, actualAmount: 90, status: "paid" });
  assert.deepEqual(amountDraft({ startDate: "2027-01-10" }, 90, today), { plannedAmount: 90, actualAmount: 90, status: "paid" });
  assert.equal(amountDraft({ startDate: "2027-01-10" }, 90, today, true).status, "paid");
  assert.deepEqual(amountDraft({ startDate: null }, null, today), { status: "paid" });
});

test("الإضافة المنتظرة تُؤخذ مرة واحدة ومن حدثها فقط", () => {
  startQuickAdd({ eventId: "a", kind: "manual", amount: 5 });
  assert.equal(takeQuickAdd("b"), null);
  assert.equal(takeQuickAdd("a"), null, "لا تنتظر بعد فتح حدث آخر");
  startQuickAdd({ eventId: "a", kind: "paste", text: "x" });
  assert.equal(takeQuickAdd("a")?.kind, "paste");
  assert.equal(takeQuickAdd("a"), null);
});

test("الماء: يتموّج من اللمس ثم يسكن، ولا ينفلت مع لمس متكرر", () => {
  const s = makeSurface(56);
  assert.ok(isStill(s));
  for (let i = 0; i < 300; i++) { splash(s, (i % 10) / 10, 7); stepSurface(s); }
  assert.ok(s.y.every((v) => Number.isFinite(v) && Math.abs(v) < 200));
  let steps = 0;
  while (!isStill(s) && steps < 5000) { stepSurface(s); steps++; }
  assert.ok(steps < 5000, "السطح لا يسكن فيبقى الرسم شغالًا");
});

test("ارتفاع الماء داخل الحدود", () => {
  assert.ok(waterLevel(0, false) >= 0.08 - 1e-9);
  for (const p of [-50, 0, 40, 100, 900, NaN]) for (const over of [true, false]) {
    const l = waterLevel(p, over);
    assert.ok(l >= 0 && l <= 1, `${p}/${over} → ${l}`);
  }
  assert.ok(waterLevel(80, false) > waterLevel(20, false));
  for (const p of [-50, 0, 40, 100, 900, NaN]) assert.ok(remainLevel(p) >= 0.1 && remainLevel(p) <= 0.9);
  assert.ok(remainLevel(80) < remainLevel(20), "الماء ينزل مع الصرف");
  assert.ok(remainLevel(100, true) < 0.2);
});
