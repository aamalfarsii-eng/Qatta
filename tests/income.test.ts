import { test } from "node:test";
import assert from "node:assert/strict";
import { createEventBundle, createItem, createParticipant } from "../src/lib/factory.ts";
import { INCOME_KEY, addRecurring, dayInMonth, missingRecurring, monthLedger, buildView, hasBuild, mergeBuildView, startIncome, stopIncome, netHistory, netTotals, packIncome, runningStats, unpackIncome } from "../src/lib/income.ts";
import { computeBalances, computeTotals, computeTransfers, participantLinks, participantSummary, removeParticipantSafely, spreadParticipantShare } from "../src/lib/accounting.ts";
import { bundleChanged, mergeBundles, saveDiff } from "../src/lib/merge.ts";
import { dashboardAlerts } from "../src/lib/alerts.ts";
import { projectWorkbook } from "../src/lib/projectWorkbook.ts";
import { projectReport } from "../src/lib/projectReport.ts";
import { buildWhatsAppSummary } from "../src/lib/whatsapp.ts";
import type { EventBundle } from "../src/types/budget.ts";

const me = { id: "11111111-1111-4111-8111-111111111111", displayName: "أحمد", phoneNormalized: "+966500000001", createdAt: "2026-01-01T00:00:00Z" };
function shop() {
  const b = createEventBundle(me, { name: "محل", type: "project", baseCurrency: "SAR", running: true });
  const mine = b.participants[0].id;
  const row = (title: string, amount: number, date: string, more = {}) => createItem(b.event, { title, categoryKey: "supplies", plannedAmount: amount, actualAmount: amount, status: "paid", paidByParticipantId: mine, dueDate: date, ...more });
  b.income = [row("إيجار", 5000, "2026-11-05", { recurring: true }), row("مبيعات", 1200.55, "2026-12-02")];
  b.items = [row("راتب", 2000, "2026-11-30", { recurring: true }), row("كهرباء", 300.25, "2026-12-10")];
  return { b, mine, row };
}

test("الصافي = الدخل − المصاريف، شهريًا وكليًا، والمصروف لا يشمل الدخل", () => {
  const { b } = shop();
  assert.deepEqual(netTotals(b), { income: 6200.55, expenses: 2300.25, net: 3900.3, build: 0 });
  const dec = monthLedger(b, "2026-12");
  assert.deepEqual([dec.income, dec.expenses, dec.net, dec.entries.length], [1200.55, 300.25, 900.3, 2]);
  assert.equal(computeTotals(b).actualTotal, 2300.25);
  assert.deepEqual(netHistory(b, "2026-12", 2).map((m) => m.net), [3000, 900.3]);
});

test("التخزين: الدخل يذهب ويعود كما هو، ومفتاحه يطابق قيد قاعدة البيانات", () => {
  const { b } = shop();
  assert.match(INCOME_KEY, /^custom-[0-9a-f-]+$/);
  const packed = packIncome(b);
  assert.equal(packed.items.length, 4);
  const back = unpackIncome(packed);
  assert.equal(bundleChanged({ ...b, income: b.income!.map((i) => ({ ...i, categoryKey: INCOME_KEY })) }, back), false);
  // المشروع المفعّل بلا دخل بعد يبقى مفعّلًا، والعادي لا يتأثر
  assert.deepEqual(unpackIncome(packIncome({ ...b, income: [] })).income, []);
  const plain = createEventBundle(me, { name: "بناء", type: "project" });
  assert.equal(packIncome(plain), plain);
  assert.equal(unpackIncome(plain), plain);
  // لا كتابة بلا تغيير، والدخل الجديد وحده يُكتب، والإيقاف يحذف العلامة
  assert.deepEqual(saveDiff(packed, packed, packed).items, { write: [], remove: [] });
  const more = packIncome({ ...b, income: [...b.income!, { ...b.income![0], id: "x", title: "عميل" }] });
  assert.deepEqual(saveDiff(more, packed, packed).items.write.map((i) => i.title), ["عميل"]);
  assert.deepEqual(saveDiff(more, packed, packed).categories, { write: [], remove: [] });
  const { income: _off, ...off } = b;
  assert.deepEqual(saveDiff(packIncome(off), packed, packed).categories.remove, [b.event.id]);
});

test("الحفظ ثم القراءة لا يظهر كتعديل من شخص آخر", () => {
  const { b } = shop();
  const { recurring: _r, ...read } = { ...b.income![1], recurring: false };
  assert.equal(bundleChanged({ ...b, income: [{ ...b.income![1], recurring: false }] }, { ...b, income: [read] }), false);
  assert.deepEqual(b.event.phases, []);
});

test("المتكرر يُقترح مرة، ويُضاف غير مستلم فلا يغيّر الصافي حتى يُؤكد", () => {
  const { b } = shop();
  assert.deepEqual(missingRecurring(b, "2026-12").map((x) => x.item.title), ["إيجار", "راتب"]);
  const next = addRecurring(b, "2026-12");
  const m = monthLedger(next, "2026-12");
  assert.equal(m.net, 900.3);
  assert.deepEqual(m.pending.map((x) => x.item.title).sort(), ["إيجار", "راتب"].sort());
  assert.equal(missingRecurring(next, "2026-12").length, 0);
  assert.equal(dayInMonth("2027-02", 31), "2027-02-28");
});

test("الشركاء: من استلم الدخل يحوّل لشريكه نصيبه من الصافي", () => {
  const { b, row } = shop();
  const p = createParticipant(b.event.id, { displayName: "سعد" });
  b.participants.push(p);
  b.income = [row("إيجار", 1000, "2026-12-01")];
  b.items = [row("كهرباء", 200, "2026-12-01")];
  assert.deepEqual(computeTransfers(b).map((t) => [t.toParticipantId, t.amount]), [[p.id, 400]]);
  assert.equal(participantSummary(b, p.id)!.actualShare, -400);
  assert.equal(Math.abs(computeBalances(b).reduce((s, x) => s + x.net, 0)) < 0.001, true);
  // دخل حساب المشروع لا يدخل التسوية
  assert.equal(computeTransfers({ ...b, items: [], income: [{ ...b.income[0], paidByParticipantId: null }] }).length, 0);
  // حذف الشريك لا يغيّر رصيده ولا يخلط الدخل بالمصاريف
  assert.equal(participantLinks(b, p.id).linked, true);
  const gone = removeParticipantSafely(b, p.id).bundle;
  assert.deepEqual([gone.items.length, gone.income!.length], [1, 1]);
  assert.equal(computeBalances(gone).find((x) => x.participantId === p.id)!.net, 400);
  const spread = spreadParticipantShare(b, p.id).bundle;
  assert.deepEqual([spread.items.length, spread.income!.length, computeTransfers(spread).length], [1, 1, 0]);
});

test("جهازان يسجلان دخلًا في الوقت نفسه: يبقى الاثنان", () => {
  const { b, row } = shop();
  const mine: EventBundle = { ...b, income: [...b.income!, row("أ", 1, "2026-12-03")] };
  const theirs: EventBundle = { ...b, income: [...b.income!, row("ب", 2, "2026-12-03")] };
  assert.equal(mergeBundles(b, mine, theirs).bundle.income!.length, 4);
  const { income: _i, ...plain } = b;
  assert.deepEqual(mergeBundles(plain, { ...plain, income: [] }, plain).bundle.income, []);
  assert.equal("income" in mergeBundles(plain, plain, plain).bundle, false);
});

test("القائمة والتقرير والواتساب", () => {
  const { b } = shop();
  const s = { ...b.event, isOwner: true, participantCount: 1, archivedAt: null, plannedTotal: 100, actualTotal: 2300.25, running: runningStats(b, "2026-12") };
  assert.deepEqual(s.running, { income: 1200.55, expenses: 300.25, net: 900.3, totalNet: 3900.3 });
  assert.equal(dashboardAlerts([s]).some((a) => a.kind === "over"), false);
  assert.equal(projectWorkbook(b, projectReport(b)).length > 500, true);
  assert.match(buildWhatsAppSummary(b), /الصافي: 3,900\.30/);
});

test("مشروع بدأ بناءً ثم صار له دخل: كلفة البناء وحدها، والصافي من التشغيل", () => {
  const b = createEventBundle(me, { name: "عمارة", type: "project", baseCurrency: "SAR" });
  b.event.createdAt = "2026-09-01T00:00:00Z";
  const at = (title: string, amount: number, createdAt: string, more = {}) => ({ ...createItem(b.event, { title, categoryKey: "supplies", plannedAmount: amount, actualAmount: amount, status: "paid", paidByParticipantId: b.participants[0].id, dueDate: "2026-12-10", ...more }), createdAt });
  b.items = [at("أساسات", 9000, "2026-10-01T00:00:00.123456+00:00"), at("دفعة باقية", 1000, "2026-10-02T00:00:00.123456+00:00", { actualAmount: null, status: "planned" })];
  assert.equal(hasBuild(shop().b), false);
  const run = startIncome(b);
  run.income = [at("إيجار", 3000, "2026-12-10T00:00:00Z")];
  run.items = [...run.items, at("كهرباء", 500, "2026-12-11T00:00:00Z"), at("دهان", 200, "2026-12-12T00:00:00Z", { phaseId: "p1" })];
  assert.deepEqual(netTotals(run), { income: 3000, expenses: 500, net: 2500, build: 9200 });
  assert.equal(monthLedger(run, "2026-12").net, 2500);
  assert.equal(hasBuild(run), true);
  // وقت البداية يبقى بعد الحفظ والقراءة والدمج
  const back = unpackIncome(packIncome(run));
  assert.equal(back.incomeSince, run.incomeSince);
  assert.equal(bundleChanged(run, { ...back, income: run.income }), false);
  assert.equal(mergeBundles(b, startIncome(b), b).bundle.incomeSince, run.incomeSince);
  assert.equal(mergeBundles(run, { ...run, event: { ...run.event, name: "س" } }, run).bundle.incomeSince, run.incomeSince);
  assert.equal("incomeSince" in mergeBundles(startIncome(b), stopIncome(b), startIncome(b)).bundle, false);
  // صفحة البناء ترى بنود البناء وحدها، وتعديلها لا يمس التشغيل
  const view = buildView(run);
  assert.deepEqual([view.items.map((i) => i.title), view.income], [["أساسات", "دفعة باقية", "دهان"], undefined]);
  const merged = mergeBuildView(run, { ...view, items: view.items.slice(1) });
  assert.deepEqual([merged.items.map((i) => i.title), merged.income!.length, merged.incomeSince], [["دفعة باقية", "دهان", "كهرباء"], 1, run.incomeSince]);
  assert.match(buildWhatsAppSummary(run, {}), /كلفة البناء/);
});
