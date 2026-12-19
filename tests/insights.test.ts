import { test } from "node:test";
import assert from "node:assert/strict";
import type { Profile } from "../src/types/budget.ts";
import { createEventBundle, createItem } from "../src/lib/factory.ts";
import { billMonths, buildDigest, cleanName, eventStatus, hasData, pickEvents, toResult } from "../src/lib/insights.ts";

const owner: Profile = { id: "u1", phoneNormalized: "+966501111111", displayName: "محمد", createdAt: "" };

function trip(name: string, start: string, end: string, lodging: [number, number | null], food: [number, number | null]) {
  const b = createEventBundle(owner, { name, type: "trip", startDate: start, endDate: end });
  const cat = (k: string) => b.categories.find((c) => c.key === k)!.key;
  b.items.push(createItem(b.event, { title: "فندق", categoryKey: cat("lodging"), plannedAmount: lodging[0], actualAmount: lodging[1] }));
  b.items.push(createItem(b.event, { title: "أكل", categoryKey: cat("food"), plannedAmount: food[0], actualAmount: food[1] }));
  return b;
}

test("ملخص التحليل: حالة الحدث وأيامه وتجاوزه وتصنيفاته، بلا أسماء أشخاص أو جوالات", () => {
  const a = trip("أبها\nالصيف", "2026-07-01", "2026-07-05", [2000, 2600], [800, 700]);
  const b = trip("جدة", "2027-01-10", "2027-01-12", [1500, null], [600, null]);
  const d = buildDigest({ today: "2026-12-19", bundles: [a, b] });
  assert.equal(d.events.length, 2);
  const [x, y] = d.events;
  assert.equal(x.name, "أبها الصيف");
  assert.equal(x.status, "done");
  assert.equal(x.days, 5);
  assert.equal(x.month, "2026-07");
  assert.equal(x.planned, 2800);
  assert.equal(x.actual, 3300);
  assert.equal(x.over, 500);
  assert.deepEqual(x.cats.map((c) => [c.key, c.planned, c.actual]), [["lodging", 2000, 2600], ["food", 800, 700]]);
  assert.equal(y.status, "upcoming");
  assert.equal(y.actual, 0);
  const lodging = d.categories.find((c) => c.key === "lodging")!;
  assert.deepEqual([lodging.planned, lodging.actual], [3500, 2600]);
  const text = JSON.stringify(d);
  assert.ok(!text.includes("+9665") && !text.includes("محمد"), "لا جوال ولا اسم المالك في الملخص");
});

test("حالة الحدث من التواريخ", () => {
  assert.equal(eventStatus(null, null, "2026-12-19"), "undated");
  assert.equal(eventStatus("2026-12-18", "2026-12-20", "2026-12-19"), "ongoing");
  assert.equal(eventStatus("2026-12-18", null, "2026-12-19"), "ongoing");
  assert.equal(eventStatus(null, "2026-01-01", "2026-12-19"), "done");
});

test("الاسم يُنظّف من رموز التحكم ويُقصّ", () => {
  assert.equal(cleanName("  <b>رحلة</b>\t{x} "), "b رحلة /b x");
  assert.equal([...cleanName("ا".repeat(80))].length, 40);
  assert.equal(cleanName("   "), "—");
});

test("الفواتير: مجموع وعدد لكل شهر وعملة، آخر ستة أشهر فقط، ويُتجاهل الفاسد", () => {
  const rows = [
    ...["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].map((m) => ({ date: m + "-03", amount: "100", currency: "SAR" })),
    { date: "2026-11-20", amount: "1,250.50", currency: "SAR" },
    { date: "2026-11-21", amount: "20", currency: "USD" },
    { date: "", amount: "50", currency: "SAR" },
    { date: "2026-11-22", amount: "abc", currency: "SAR" },
  ];
  const m = billMonths(rows);
  assert.equal(m[0].month, "2026-06");
  const nov = m.filter((x) => x.month === "2026-11");
  assert.deepEqual(nov.map((x) => [x.currency, x.total, x.count]), [["SAR", 1350.5, 2], ["USD", 20, 1]]);
});

test("اختيار الأحداث: الأحدث أولاً، ويُستبعد الفارغ، وبحد أقصى 20", () => {
  const list = Array.from({ length: 25 }, (_, i) => ({ id: String(i), updatedAt: `2026-12-${String(i + 1).padStart(2, "0")}`, plannedTotal: i === 24 ? 0 : 10, actualTotal: 0 }));
  const picked = pickEvents(list);
  assert.equal(picked.length, 20);
  assert.equal(picked[0].id, "23");
});

test("لا بيانات = لا تحليل، ومصروف البيت بأشهره غير الفارغة", () => {
  assert.equal(hasData(buildDigest({ today: "2026-12-19", bundles: [] })), false);
  const empty = { month: "2026-10", income: 0, fixed: 0, fixedPlanned: 0, variable: 0, variablePlanned: 0, saved: 0 };
  const d = buildDigest({ today: "2026-12-19", bundles: [], home: { currency: "SAR", months: [empty, { ...empty, month: "2026-11", income: 9000, fixed: 4000 }] } });
  assert.equal(hasData(d), true);
  assert.deepEqual(d.home?.months.map((m) => m.month), ["2026-11"]);
});

test("رد الخادم يُتحقق منه قبل العرض", () => {
  assert.equal(toResult(null), null);
  assert.equal(toResult({ headline: "x", points: [] }), null);
  const r = toResult({ headline: " ملخص ", points: [{ tone: "warn", title: "السكن", detail: "تجاوز" }, { tone: "bad", title: "x", detail: "y" }, { tone: "tip", title: "", detail: "z" }] });
  assert.deepEqual(r, { headline: "ملخص", points: [{ tone: "warn", title: "السكن", detail: "تجاوز" }] });
});

test("مصروف البيت في الملخص: أرقام الشهر فقط بلا أسماء الأسطر، ولا شهور مستقبلية", async () => {
  const { DEFAULT_SETTINGS } = await import("../src/types/plan.ts");
  const { newLine } = await import("../src/lib/plan.ts");
  const { homeDigest } = await import("../src/lib/insights.ts");
  const p = {
    household: { id: "h1", name: "بيتنا", ownerId: "u1", currency: "SAR", settings: { ...DEFAULT_SETTINGS }, createdAt: "" },
    members: [], months: [], lines: [], pockets: [], transfers: [], hidden: [], activity: [],
  } as unknown as import("../src/types/plan.ts").PlanBundle;
  p.lines.push(
    newLine(p, "u1", { kind: "income", monthKey: "2026-11", title: "راتب سري", planned: 10000, actual: 10000 }),
    newLine(p, "u1", { kind: "fixed", monthKey: "2026-11", title: "إيجار", planned: 3000, actual: 3000 }),
    newLine(p, "u1", { kind: "variable", monthKey: "2026-11", title: "مقاضي", planned: 2000, actual: 2500 }),
    newLine(p, "u1", { kind: "fixed", monthKey: "2027-02", title: "قسط", planned: 900, actual: null }),
  );
  const h = homeDigest(p, "2026-12-19");
  assert.equal(h.currency, "SAR");
  assert.deepEqual(h.months, [{ month: "2026-11", income: 10000, fixed: 3000, fixedPlanned: 3000, variable: 2500, variablePlanned: 2000, saved: 0 }]);
  assert.ok(!JSON.stringify(h).includes("راتب"));
});
