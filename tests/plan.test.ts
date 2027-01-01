import { test } from "node:test";
import assert from "node:assert/strict";
import type { Household, PlanBundle, Pocket } from "../src/types/plan.ts";
import { DEFAULT_SETTINGS } from "../src/types/plan.ts";
import {
  buildClose,
  closePreview,
  closeTransfersOf,
  buildYearClose,
  futureCopies,
  isYearClosed,
  makeTransfer,
  monthTotals,
  newLine,
  pocketBalance,
  reopenYear,
  roleOf,
  savingStatus,
  startMonth,
  missingCaps,
  SHARED_SHARE_NOTE,
  transfersIssue,
  yearClosePreview,
  yearSummary,
} from "../src/lib/plan.ts";

const ME = "u-me";

function pocket(id: string, kind: Pocket["kind"], ownerId: string | null = null): Pocket {
  return { id, householdId: "h1", kind, name: id, goal: null, ownerId, createdAt: "2026-01-01T00:00:00Z" };
}

function plan(): PlanBundle {
  const household: Household = { id: "h1", name: "بيتنا", ownerId: ME, currency: "SAR", settings: { ...DEFAULT_SETTINGS }, createdAt: "2026-01-01T00:00:00Z" };
  return {
    household,
    members: [{ id: "m1", householdId: "h1", profileId: ME, displayName: "أحمد", phoneNormalized: "+966500000001", role: "manager", createdAt: "" }],
    months: [],
    lines: [],
    pockets: [pocket("tre", "treasury"), pocket("emg", "emergency"), pocket("inv", "investment"), pocket("mine", "custom", ME)],
    transfers: [],
    hidden: [],
    activity: [],
  };
}

function withLines(p: PlanBundle, key: string) {
  p.lines.push(
    newLine(p, ME, { kind: "income", monthKey: key, title: "راتب", planned: 10000, actual: 10000 }),
    newLine(p, ME, { kind: "fixed", monthKey: key, title: "إيجار", planned: 3000, actual: 3000 }),
    newLine(p, ME, { kind: "variable", monthKey: key, title: "مقاضي", planned: 2000, actual: 1500.5 }),
  );
  return p;
}

test("حسابات الشهر: الدخل ناقص المصروف والمخطط ناقص الادخار", () => {
  const p = withLines(plan(), "2026-03");
  const t = monthTotals(p, "2026-03");
  assert.equal(t.spent, 4500.5);
  assert.equal(t.remaining, 5499.5);
  // ادخار 10% طوارئ + 5% استثمار من 10000
  assert.equal(t.savingPlanned, 1500);
  assert.equal(t.plannedRemaining, 10000 - 3000 - 2000 - 1500);
});

test("الأسطر الخاصة لغيرك تدخل في المجاميع بلا تفاصيل", () => {
  const p = withLines(plan(), "2026-03");
  p.hidden.push({ monthKey: "2026-03", kind: "variable", planned: 500, actual: 400 });
  const t = monthTotals(p, "2026-03");
  assert.equal(t.variable.actual, 1900.5);
  assert.equal(t.remaining, 5099.5);
});

test("دفعة الادخار تنقص المتبقي وتزيد رصيد الجيب", () => {
  const p = withLines(plan(), "2026-03");
  p.transfers.push(makeTransfer(p, ME, { fromKind: "month", fromRef: "2026-03", toKind: "pocket", toRef: "emg", amount: 1000, suggested: 1000, reason: "saving", monthKey: "2026-03" }));
  assert.equal(pocketBalance(p, "emg"), 1000);
  assert.equal(monthTotals(p, "2026-03").remaining, 4499.5);
  const s = savingStatus(p, "2026-03", "emergency");
  assert.equal(s.suggested, 1000);
  assert.equal(s.done, 1000);
});

test("إقفال شهر بفائض: جزء للخزينة والباقي يُرحّل ويُحفظ المقترح والمختار", () => {
  const p = withLines(plan(), "2026-03");
  const pre = closePreview(p, "2026-03", {});
  assert.equal(pre.suggestedTreasury, 5499.5);
  const { transfers, month } = buildClose(p, "2026-03", { toTreasury: 4000 }, ME);
  assert.equal(month.status, "closed");
  p.transfers.push(...transfers);
  p.months.push(month);
  const toTre = transfers.find((t) => t.reason === "close")!;
  assert.equal(toTre.amount, 4000);
  assert.equal(toTre.suggested, 5499.5);
  assert.equal(pocketBalance(p, "tre"), 4000);
  assert.equal(monthTotals(p, "2026-03").remaining, 0);
  const april = monthTotals(p, "2026-04");
  assert.equal(april.prevCarry, 1499.5);
  assert.equal(april.remaining, 1499.5);
});

test("إقفال شهر بعجز: سحب من الخزينة بقدر رصيدها والباقي عجز على الشهر القادم", () => {
  const p = plan();
  p.transfers.push(makeTransfer(p, ME, { fromKind: "external", fromRef: null, toKind: "pocket", toRef: "tre", amount: 300, reason: "deposit" }));
  p.lines.push(newLine(p, ME, { kind: "income", monthKey: "2026-05", title: "راتب", planned: 1000, actual: 1000 }));
  p.lines.push(newLine(p, ME, { kind: "fixed", monthKey: "2026-05", title: "إيجار", planned: 1500, actual: 1500 }));
  const pre = closePreview(p, "2026-05", {});
  assert.equal(pre.remaining, -500);
  assert.equal(pre.suggestedTreasury, 300);
  assert.equal(pre.carry, -200);
  const { transfers, month } = buildClose(p, "2026-05", {}, ME);
  p.transfers.push(...transfers);
  p.months.push(month);
  assert.equal(pocketBalance(p, "tre"), 0);
  assert.equal(monthTotals(p, "2026-05").remaining, 0);
  assert.equal(monthTotals(p, "2026-06").prevCarry, -200);
  assert.equal(monthTotals(p, "2026-06").remaining, -200);
  assert.equal(closeTransfersOf(p, "2026-05").length, 2);
});

test("بدء شهر جديد ينسخ المتكرر وسقوف المصاريف الشهرية بمبلغ فعلي فارغ", () => {
  const p = withLines(plan(), "2026-03");
  // مصروف مفرد بلا سقف وحصة من المشتركة: ما ينتقلون
  p.lines.push(
    newLine(p, ME, { kind: "variable", monthKey: "2026-03", title: "مطعم", planned: 0, actual: 80 }),
    newLine(p, ME, { kind: "variable", monthKey: "2026-03", title: "حصتي في جيران", planned: 300, note: SHARED_SHARE_NOTE }),
  );
  const { lines } = startMonth(p, "2026-04");
  assert.deepEqual(lines.map((l) => l.title).sort(), ["إيجار", "راتب", "مقاضي"]);
  assert.equal(lines.find((l) => l.title === "مقاضي")!.planned, 2000);
  assert.ok(lines.every((l) => l.actual === null && l.monthKey === "2026-04"));
  p.lines.push(...lines);
  // تكرار البدء لا يكرر الأسطر
  assert.equal(startMonth(p, "2026-04").lines.length, 0);
  const rent = p.lines.find((l) => l.title === "إيجار" && l.monthKey === "2026-03")!;
  assert.equal(futureCopies(p, rent).length, 1);
});

test("الجيب الشخصي يجعل التحويل خاصاً بصاحبه", () => {
  const p = plan();
  const t = makeTransfer(p, ME, { fromKind: "external", fromRef: null, toKind: "pocket", toRef: "mine", amount: 50, reason: "deposit" });
  assert.equal(t.privateTo, ME);
  const t2 = makeTransfer(p, ME, { fromKind: "external", fromRef: null, toKind: "pocket", toRef: "tre", amount: 50, reason: "deposit" });
  assert.equal(t2.privateTo, null);
  // من الخزينة المشتركة لجيب شخصي: يشوفها الكل حتى يتطابق رصيد الخزينة ويصل الطلب للمدير
  const t3 = makeTransfer(p, ME, { fromKind: "pocket", fromRef: "tre", toKind: "pocket", toRef: "mine", amount: 50, reason: "move" });
  assert.equal(t3.privateTo, null);
});

test("السحب يُفحص على أحدث رصيد: سحبان من جهازين لا ينزلان الخزينة تحت الصفر", () => {
  const p = plan();
  p.transfers.push(makeTransfer(p, ME, { fromKind: "external", fromRef: null, toKind: "pocket", toRef: "tre", amount: 1000, reason: "deposit" }));
  const out = (amount: number, toKind: "external" | "month" = "external") =>
    makeTransfer(p, ME, { fromKind: "pocket", fromRef: "tre", toKind, toRef: toKind === "month" ? "2026-03" : null, amount, reason: "withdraw" });
  const a = out(800);
  assert.equal(transfersIssue(p, [a]), null);
  const later = { ...p, transfers: [...p.transfers, a] };
  assert.equal(transfersIssue(later, [out(800)]), "balance");
  assert.equal(transfersIssue(later, [out(200)]), null);
  assert.equal(transfersIssue(later, [out(150), out(100)]), "balance");
  assert.equal(transfersIssue(later, [a]), null, "إعادة حفظ نفس الحركة لا تُحسب مرتين");
  const w = withLines(p, "2026-03");
  w.months.push(buildClose(w, "2026-03", {}, ME).month);
  assert.equal(transfersIssue(w, [out(100, "month")]), "closed");
});

test("المالك مدير دائماً", () => {
  const p = plan();
  p.members = [];
  assert.equal(roleOf(p, { id: ME, phoneNormalized: "", displayName: "", createdAt: "" }), "manager");
  assert.equal(roleOf(p, { id: "x", phoneNormalized: "", displayName: "", createdAt: "" }), null);
});

test("ملخص السنة", () => {
  const p = withLines(plan(), "2026-03");
  withLines(p, "2026-04");
  const y = yearSummary(p, 2026);
  assert.equal(y.rows.length, 2);
  assert.equal(y.income, 20000);
  assert.equal(y.spent, 9001);
});

test("إقفال السنة: يطلب إقفال الشهور، ويكمّل الطوارئ أول والباقي للاستثمار، ويرجع لو انفتحت", () => {
  const p = withLines(plan(), "2026-11");
  withLines(p, "2026-12");
  p.pockets = p.pockets.map((x) => (x.id === "emg" ? { ...x, goal: 3000 } : x));
  assert.deepEqual(yearClosePreview(p, 2026).openMonths, ["2026-11", "2026-12"]);

  for (const key of ["2026-11", "2026-12"]) {
    const { transfers, month } = buildClose(p, key, { toTreasury: 2000 }, ME);
    p.transfers.push(...transfers);
    p.months.push(month);
  }
  const pre = yearClosePreview(p, 2026);
  assert.deepEqual(pre.openMonths, []);
  assert.equal(pre.treasuryGrowth, 4000);
  assert.equal(pre.toEmergency, 3000);
  assert.equal(pre.toInvestment, 1000);

  // المستخدم يختار أقل من المقترح للاستثمار
  const { household, transfers } = buildYearClose(p, 2026, { toEmergency: 3000, toInvestment: 500 }, ME);
  p.household = household;
  p.transfers.push(...transfers);
  assert.ok(isYearClosed(p, 2026));
  assert.equal(pocketBalance(p, "emg"), 3000);
  assert.equal(pocketBalance(p, "inv"), 500);
  assert.equal(pocketBalance(p, "tre"), 500);

  const back = reopenYear(p, 2026);
  assert.equal(back.transferIds.length, 2);
  p.household = back.household;
  p.transfers = p.transfers.filter((t) => !back.transferIds.includes(t.id));
  assert.ok(!isYearClosed(p, 2026));
  assert.equal(pocketBalance(p, "tre"), 4000);
});

test("إقفال السنة لا ينقل أكثر من رصيد الخزينة", () => {
  const p = withLines(plan(), "2026-12");
  const { transfers, month } = buildClose(p, "2026-12", { toTreasury: 1000 }, ME);
  p.transfers.push(...transfers);
  p.months.push(month);
  const { transfers: moves } = buildYearClose(p, 2026, { toEmergency: 800, toInvestment: 900 }, ME);
  assert.deepEqual(moves.map((t) => t.amount), [800, 200]);
});

test("الشهر الجديد ياخذ المبلغ الافتراضي المحفوظ للبند المتكرر", () => {
  const p = withLines(plan(), "2026-03");
  const salary = p.lines.find((l) => l.title === "راتب" && l.monthKey === "2026-03")!;
  const series = salary.seriesId ?? salary.id;
  p.household.settings.lineDefaults = { [series]: 12345 };
  const { lines } = startMonth(p, "2026-04");
  const copy = lines.find((l) => l.title === "راتب")!;
  assert.equal(copy.planned, 12345);
  assert.equal(copy.seriesId, series);
  assert.equal(lines.find((l) => l.title === "إيجار")!.planned, p.lines.find((l) => l.title === "إيجار")!.planned);
});

import {spendingAlerts} from "../src/lib/plan.ts";
test("Spending alerts respect private lines, missing months, year boundary and median",()=>{
 const sample=[["2027-01",100],["2027-01",50],["2026-12",100],["2026-11",90],["2026-10",900]].map(([m,n])=>({monthKey:String(m),actual:Number(n),isPrivate:false,householdId:"h",kind:"variable" as const,title:"Food"}));
 assert.deepEqual(spendingAlerts(sample,"2027-01","h"),[{title:"Food",current:150,typical:100,increase:50}]);
 assert.deepEqual(spendingAlerts(sample.slice(0,-1),"2027-01","h"),[]);
 assert.deepEqual(spendingAlerts(sample,"2027-01","x"),[]);
 sample[1].isPrivate=true;
 assert.deepEqual(spendingAlerts(sample,"2027-01","h"),[]);
});

test("سقوف شهر بدأ قبل انتقال السقوف: نعرضها للنسخ مرة وحدة", () => {
  const p = withLines(plan(), "2026-03");
  // أبريل بدأ بالنظام القديم: الدخل والثابت بس
  p.lines.push(newLine(p, ME, { kind: "income", monthKey: "2026-04", title: "راتب", planned: 10000 }));
  assert.deepEqual(missingCaps(p, "2026-04").map((l) => l.title), ["مقاضي"]);
  // بعد ما يضيف سقف بنفس الاسم ما نعرضه
  p.lines.push(newLine(p, ME, { kind: "variable", monthKey: "2026-04", title: "مقاضي", planned: 1800 }));
  assert.equal(missingCaps(p, "2026-04").length, 0);
  // شهر فاضي ما نعرض له شي (يبدأ تلقائيًا)
  assert.equal(missingCaps(p, "2026-05").length, 0);
});
