import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { eventStory, firstName, greeting, houseStory } from "../src/lib/heroFacts.ts";
import { t } from "../src/lib/i18n.ts";
import type { EventSummary } from "../src/types/budget.ts";

const ev = (x: Partial<EventSummary>): EventSummary => ({ id: "1", name: "س", type: "trip", baseCurrency: "SAR", startDate: null, endDate: null, participantCount: 2, plannedTotal: 100, actualTotal: 40, updatedAt: "", isOwner: true, archivedAt: null, ...x });
const today = "2026-12-30";

test("الاسم والتحية", () => {
  assert.equal(firstName("أحمد الفارسي"), "أحمد");
  assert.equal(firstName("عبد الله سالم"), "عبد الله");
  assert.equal(firstName(""), "");
  assert.deepEqual([3, 4, 11, 12, 22].map(greeting), ["مساء الخير", "صباح الخير", "صباح الخير", "مساء الخير", "مساء الخير"]);
});

test("مشهد الرحلة يقرب مع الموعد، والمناسبة لها مشهدها", () => {
  const far = eventStory(ev({ startDate: "2027-03-30" }), today), near = eventStory(ev({ startDate: "2027-01-02" }), today), now = eventStory(ev({ startDate: today }), today);
  assert.equal(far.fill, 0);
  assert.ok(near.fill > 0.8 && near.fill < 1);
  assert.equal(now.fill, 1);
  assert.ok(near.facts.includes("موعدكم بعد 3 أيام"));
  assert.equal(eventStory(ev({ type: "birthday" }), today).scene, "party");
  // حدث فات موعده لا نقول له «موعدكم»
  assert.ok(!eventStory(ev({ startDate: "2026-11-01", endDate: "2026-11-02" }), today).facts.some((f) => f.includes("موعدكم")));
});

test("المشروع: المستعجل أولًا، والمبنى بقدر الإنجاز، ومن لا يرى المبالغ لا تظهر له", () => {
  const p = ev({ type: "project", projectStats: { progress: 62, late: 1, review: 0, restricted: false, mine: [] }, due: { overdue: 2, soon: 1, amount: 9, next: null } });
  const s = eventStory(p, today);
  assert.equal(s.fill, 0.62);
  assert.equal(s.facts[0], "دفعات متأخرة: 2");
  assert.ok(s.worry && s.facts.includes("المشروع وصل 62٪"));
  const hidden = eventStory({ ...p, projectStats: { ...p.projectStats!, restricted: true } }, today);
  assert.deepEqual(hidden.facts, ["مهام متأخرة: 1", "مهامك وصلت 62٪"]);
  const run = eventStory({ ...p, due: undefined, running: { income: 100, expenses: 150, net: -50, totalNet: 0 } }, today);
  assert.equal(run.scene, "shop");
  assert.ok(run.worry && run.facts[0].startsWith("خسارة هذا الشهر"));
});

test("شهر البيت", () => {
  const s = houseStory({ remaining: 25, income: 100, money: "25", daysLeft: 0 });
  assert.equal(s.fill, 0.25);
  assert.deepEqual(s.facts, ["باقي لك 25", "بقي 25٪ من دخل الشهر", "اليوم آخر يوم في الشهر"]);
  const over = houseStory({ remaining: -5, income: 0, money: "5", daysLeft: null });
  assert.ok(over.worry && over.fill === 0 && over.facts.length === 1);
});

test("كل خبر له ترجمة إنجليزية", () => {
  const keys = [...readFileSync("src/lib/heroFacts.ts", "utf8").matchAll(/"([^"\n]*[\u0621-\u064A][^"\n]*)"/g)].map((m) => m[1]).filter((k) => k !== "الآن");
  assert.ok(keys.length > 15);
  for (const k of keys) assert.ok(!/[\u0621-\u064A]/.test(t(k, undefined, "en")), k);
});
