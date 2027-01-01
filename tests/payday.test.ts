import { test } from "node:test";
import assert from "node:assert/strict";
import { newLine, untilPayday, monthAhead } from "../src/lib/plan.ts";
import { DEFAULT_SETTINGS, type PlanBundle } from "../src/types/plan.ts";

const mk = (): PlanBundle => ({
  household: { id: "h", name: "بيت", ownerId: "u", currency: "SAR", settings: { ...DEFAULT_SETTINGS, savings: [] } as PlanBundle["household"]["settings"], createdAt: "" },
  members: [], months: [], lines: [], pockets: [], transfers: [], hidden: [], activity: [],
});

test("لين الراتب: الموجود والدخل الجاي بعد الثابت والادخار، مقسوم على الأيام", () => {
  const plan = mk();
  const add = (kind: "income" | "fixed" | "variable", planned: number, actual: number | null, day: number | null = null) =>
    plan.lines.push({ ...newLine(plan, "u", { kind, monthKey: "2027-01", title: kind, planned, actual }), day });
  add("income", 8000, 8000, 27);
  add("fixed", 3500, 2000);
  add("fixed", 1500, null);
  add("variable", 1200, 400);
  const r = untilPayday(plan, "2027-01", new Date(2027, 0, 12));
  const a = monthAhead(plan, "2027-01");
  assert.equal(r.spendable, a.free + a.variable);
  assert.equal(r.payday, 27);
  assert.equal(r.days, 15);
  assert.equal(r.daily, Math.floor((r.spendable / 15) * 100) / 100);
});

test("لين الراتب: بعد يوم الراتب العد للشهر الجاي، وبدون يوم راتب لين آخر الشهر", () => {
  const plan = mk();
  plan.lines.push({ ...newLine(plan, "u", { kind: "income", monthKey: "2027-01", title: "راتب", planned: 5000, actual: 5000 }), day: 27 });
  assert.equal(untilPayday(plan, "2027-01", new Date(2027, 0, 28)).days, 3 + 27);
  const none = mk();
  none.lines.push(newLine(none, "u", { kind: "income", monthKey: "2027-01", title: "دخل", planned: 5000, actual: 5000 }));
  assert.equal(untilPayday(none, "2027-01", new Date(2027, 0, 30)).days, 2);
});
