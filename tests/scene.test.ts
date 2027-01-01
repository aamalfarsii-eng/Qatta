import { test } from "node:test";
import assert from "node:assert/strict";
import { computeTransfers } from "../src/lib/accounting.ts";
import { emWidth } from "../src/lib/fit.ts";
import { upcomingPays } from "../src/lib/alerts.ts";
import { dateRange } from "../src/lib/dateRange.ts";
import { buildDemoDb } from "../src/lib/demo.ts";
import { monthAhead, monthTotals, newLine } from "../src/lib/plan.ts";
import { lampsLeft, residents, rooms, shopLights, storeys, vistaOf } from "../src/lib/vista.ts";
import { DEFAULT_SETTINGS, type PlanBundle } from "../src/types/plan.ts";

const demo = (type: string) => Object.values(buildDemoDb().bundles).find((b) => b.event.type === type)!;

test("الدفعات القادمة: المواعيد الصريحة فقط، ولا شيء من المؤرشف", () => {
  const b = demo("project");
  const pays = upcomingPays(b);
  assert.ok(pays.length >= 1 && pays.length <= 3);
  assert.ok(pays.every((p) => p.amount > 0 && p.date));
  assert.deepEqual(upcomingPays({ ...b, event: { ...b.event, archivedAt: "2026-01-01" } }), []);
});

test("حر لك = المتبقي والدخل المنتظر بعد الثابت والمتغير والادخار", () => {
  const plan: PlanBundle = {
    household: { id: "h", name: "بيت", ownerId: "u", currency: "SAR", settings: { ...DEFAULT_SETTINGS, savings: [] } as PlanBundle["household"]["settings"], createdAt: "" },
    members: [], months: [], lines: [], pockets: [], transfers: [], hidden: [], activity: [],
  };
  const add = (kind: "income" | "fixed" | "variable", planned: number, actual: number | null) =>
    plan.lines.push(newLine(plan, "u", { kind, monthKey: "2026-12", title: kind, planned, actual }));
  add("income", 5000, 5000);
  add("income", 1000, null);
  add("fixed", 1500, 1500);
  add("fixed", 700, null);
  add("variable", 800, 300);
  add("variable", 200, 260);
  const a = monthAhead(plan, "2026-12"), t = monthTotals(plan, "2026-12");
  assert.equal(a.fixed, 700);
  assert.equal(a.variable, 500);
  assert.equal(a.income, 1000);
  assert.equal(a.free, t.remaining + 1000 - 700 - 500 - a.saving);
});

test("موعد الحدث مختصر", () => {
  assert.equal(dateRange(null, null, "2026-12-30"), null);
  assert.equal(dateRange("2026-12-29", "2026-12-31", "2026-12-30"), "29 – 31 ديسمبر");
  assert.match(dateRange("2025-01-28", "2025-02-03", "2026-12-30")!, /2025/);
});

test("أنوار المشهد بقدر الباقي، ولا تنطفئ كلها ما دام فيه باقٍ", () => {
  assert.equal(lampsLeft(1, 12), 12);
  assert.equal(lampsLeft(0.5, 12), 6);
  assert.equal(lampsLeft(0.01, 12), 1);
  assert.equal(lampsLeft(3, 12), 12);
  assert.equal(lampsLeft(0, 12), 0);
  assert.equal(lampsLeft(-1, 12), 0);
});

test("مبنى المشروع يرتفع مع الإنجاز، ولا يكتمل قبل ١٠٠٪", () => {
  assert.deepEqual([0, 5, 20, 44, 60, 99, 100].map((p) => storeys(p)), [0, 0, 1, 2, 3, 5, 6]);
  assert.deepEqual([0, 1, 4, 5, 6, 7, 10, 12, 30].map(rooms), [4, 4, 4, 6, 6, 9, 12, 12, 12]);
});

test("البيت المشترك: شباك من عليه تحويل ينطفئ وحده", () => {
  const trip = demo("trip");
  const b = { ...trip, event: { ...trip.event, type: "monthly" as const } };
  assert.ok(residents(b).some((p) => !p.clear));
  const all = residents(b);
  assert.equal(all.length, b.participants.filter((p) => !p.removedAt).length);
  const owes = new Set(computeTransfers(b).map((t) => t.fromParticipantId));
  assert.equal(all.filter((p) => !p.clear).length, owes.size);
  assert.ok(residents({ ...b, items: [], settlements: [] }).every((p) => p.clear));
  assert.deepEqual(residents(demo("trip")), []);
});

test("المحل الرابح منوّر والخسران منطفئ، ولكل نوع مشهده", () => {
  assert.equal(shopLights(0, 0), 1);
  assert.equal(shopLights(100, 100), 0.5);
  assert.equal(shopLights(100, 50), 0.75);
  assert.equal(shopLights(100, 101), 0);
  assert.equal(shopLights(0, 10), 0);
  assert.equal(vistaOf("project"), "build");
  assert.equal(vistaOf("project", true), "shop");
  assert.equal(vistaOf("monthly"), "flat");
  assert.equal(vistaOf("trip"), "trip");
});

test("المبلغ الأطول يأخذ عرضًا أكبر فيصغر خطه", () => {
  assert.ok(emWidth("197,173.22") > emWidth("6,600"));
  assert.ok(emWidth("") >= 1);
});

test("tripLand: مشهد السفر حسب الوجهة", async () => {
  const { tripLand } = await import("../src/lib/vista.ts");
  assert.equal(tripLand(["رحلة أبها"]), "mountain");
  assert.equal(tripLand(["جدة", "رحلة أبها"]), "mountain");
  assert.equal(tripLand(["", "رحلة العلا"]), "desert");
  assert.equal(tripLand(["Dubai trip"]), "dubai");
  assert.equal(tripLand(["سفرة الشباب"]), "sea");
  assert.equal(tripLand(["مصروف البيت"]), "sea");
});

test("tripPlace: المدينة ثم دولتها ثم المدينة العامة، ويسجل المدن اللي ما لها رسمة", async () => {
  const { tripPlace } = await import("../src/lib/vista.ts");
  assert.deepEqual(tripPlace(["روما"], "صيف"), { land: "italy", missing: [] });
  assert.deepEqual(tripPlace(["ميلانو", "جدة"], "صيف"), { land: "italy", missing: [{ city: "ميلانو", country: "Italy" }] });
  assert.deepEqual(tripPlace(["Manchester"]), { land: "london", missing: [{ city: "Manchester", country: "United Kingdom" }] });
  assert.deepEqual(tripPlace(["أبوظبي"]), { land: "dubai", missing: [{ city: "أبوظبي", country: "UAE" }] });
  assert.deepEqual(tripPlace(["المدينة المنورة"]), { land: "umrah", missing: [] });
  assert.deepEqual(tripPlace(["طرابزون"]), { land: "alps", missing: [] });
  assert.deepEqual(tripPlace(["المملكة المتحدة"]).land, "london");
  assert.deepEqual(tripPlace(["بانكوك"], "رحلة"), { land: "city", missing: [{ city: "بانكوك", country: null }] });
  assert.deepEqual(tripPlace([], "رحلة اليابان"), { land: "japan", missing: [] });
  assert.deepEqual(tripPlace([], "طلعة"), { land: "sea", missing: [] });
  // غلطة حرف في الاسم، ورمز المطار، وأولوية الفندق ثم الاسم ثم الطيران
  assert.equal(tripPlace([], "ايطايا").land, "italy");
  assert.equal(tripPlace(["Montreal-Trudeau (YUL)"], "سويسرا").land, "alps");
  assert.equal(tripPlace([], "رحلة أبها").land, "mountain");
  assert.equal(tripPlace(["King Khalid Intl (RUH)"], "اختبار").land, "riyadh");
  assert.equal(tripPlace(["RIYADH"], "سفرة العلا").land, "desert");
  assert.equal(tripPlace(["روما", "الرياض"], "سفرة العلا", 1).land, "italy");
  assert.equal(tripPlace([], "مصروف البيت").land, "sea");
  assert.equal(tripPlace([], "سفرة الشباب").land, "sea");
});
