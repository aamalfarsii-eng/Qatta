import { test } from "node:test";
import assert from "node:assert/strict";
import { dueByCurrency, needsAction, pulseItems, readHiddenGroups, writeHiddenGroups, type PulseGroup } from "../src/lib/pulse.ts";
import type { EventSummary } from "../src/types/budget.ts";

const today = "2027-01-10";
const ev = (o: Partial<EventSummary>): EventSummary => ({
  id: o.id ?? "e1", name: "رحلة", type: "trip", baseCurrency: "SAR", startDate: "2027-01-20", endDate: "2027-01-25",
  participantCount: 3, plannedTotal: 1000, actualTotal: 200, updatedAt: "2027-01-01", isOwner: true, archivedAt: null, ...o,
});

test("النبض فاضي لما ما فيه شي يحتاج انتباه", () => {
  assert.deepEqual(pulseItems([ev({})], today), []);
});

test("الدفعة المتأخرة أول، ثم القريبة بالترتيب، وما بعد ٣٠ يوم ما يطلع", () => {
  const items = pulseItems([
    ev({ id: "a", pays: [{ title: "فندق", amount: 900, date: "2027-01-30" }, { title: "بعيدة", amount: 5, date: "2027-03-01" }] }),
    ev({ id: "b", baseCurrency: "USD", due: { overdue: 1, soon: 0, amount: 120, next: "2027-01-05" }, pays: [{ title: "تذاكر", amount: 300, date: "2027-01-12" }] }),
  ], today);
  assert.deepEqual(items.map((i) => i.kind + ":" + (i.what ?? i.eventId)), ["overdue:b", "pay:تذاكر", "pay:فندق"]);
  assert.equal(items[1].tone, "attention");
  assert.equal(items[2].tone, "calm");
});

test("المستحق يُجمع لكل عملة لحالها ولا تختلط العملات", () => {
  const items = pulseItems([
    ev({ id: "a", pays: [{ title: "x", amount: 100, date: "2027-01-11" }] }),
    ev({ id: "b", pays: [{ title: "y", amount: 50, date: "2027-01-12" }] }),
    ev({ id: "c", baseCurrency: "EUR", pays: [{ title: "z", amount: 70, date: "2027-01-13" }] }),
  ], today);
  assert.deepEqual(dueByCurrency(items), [{ currency: "SAR", amount: 150 }, { currency: "EUR", amount: 70 }]);
});

test("الميزانية: تجاوز بالمبلغ الزائد، وقاربت تنفد من ٨٥٪ بالمتبقي", () => {
  const [over] = pulseItems([ev({ actualTotal: 1100 })], today);
  assert.equal(over.kind, "over");
  assert.equal(over.amount, 100);
  const [near] = pulseItems([ev({ actualTotal: 900 })], today);
  assert.equal(near.kind, "near");
  assert.equal(near.amount, 100);
  assert.equal(near.pct, 90);
  assert.deepEqual(pulseItems([ev({ actualTotal: 840 })], today), []);
});

test("المشروع القائم والقطة الشهرية ما لهم تنبيه ميزانية", () => {
  assert.deepEqual(pulseItems([ev({ type: "monthly", actualTotal: 5000 })], today), []);
  assert.deepEqual(pulseItems([ev({ type: "project", actualTotal: 5000, running: { income: 1, expenses: 1, net: 0, totalNet: 0 } })], today), []);
});

test("التحويلات: حدث فيه أكثر من شخص، والمنتهي يصير أهم", () => {
  assert.equal(pulseItems([ev({ moves: 2 })], today)[0].tone, "calm");
  const past = pulseItems([ev({ moves: 2, unsettled: 2, startDate: "2026-12-01", endDate: "2026-12-05" })], today);
  assert.equal(past[0].kind, "settle");
  assert.equal(past[0].tone, "attention");
  assert.deepEqual(pulseItems([ev({ moves: 2, participantCount: 1 })], today), []);
});

test("المشاريع: المتأخر والاعتماد المطلوب", () => {
  const items = pulseItems([ev({ type: "project", plannedTotal: 0, projectStats: { progress: 40, late: 1, review: 2, restricted: false, mine: [] } })], today);
  assert.deepEqual(items.map((i) => `${i.kind}:${i.count}`), ["late:1", "review:2"]);
});

test("المؤرشف ما يطلع، والمخفي من التخصيص ما يطلع", () => {
  assert.deepEqual(pulseItems([ev({ archivedAt: "2027-01-01", actualTotal: 2000 })], today), []);
  assert.deepEqual(pulseItems([ev({ actualTotal: 2000 })], today, { hidden: new Set<PulseGroup>(["budget"]) }), []);
});

test("مصروف البيت: عجز أو قارب يخلص، وبعملة البيت", () => {
  const over = pulseItems([], today, { house: { name: "بيتنا", currency: "SAR", spent: 9000, available: 8000, remaining: -1000 } });
  assert.equal(over[0].kind, "house-over");
  assert.equal(over[0].amount, 1000);
  const near = pulseItems([], today, { house: { name: "بيتنا", currency: "AED", spent: 7000, available: 8000, remaining: 1000 } });
  assert.equal(near[0].kind, "house-near");
  assert.equal(near[0].currency, "AED");
  assert.deepEqual(pulseItems([], today, { house: { name: "بيتنا", currency: "SAR", spent: 100, available: 8000, remaining: 7900 } }), []);
});

test("الضمان القريب، وعدد ما يحتاج تصرف", () => {
  const items = pulseItems([ev({ actualTotal: 2000 })], today, { warranties: [{ billId: "b", product: "مكيف", vendor: "متجر", until: "2027-01-15", days: 5 }, { billId: "c", product: "غسالة", vendor: "متجر", until: "2027-02-05", days: 26 }] });
  assert.deepEqual(items.map((i) => i.tone), ["danger", "attention", "calm"]);
  assert.equal(needsAction(items), 2);
});

test("حفظ المخفي من التخصيص واسترجاعه، ويتجاهل القيم الغريبة", () => {
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  writeHiddenGroups(new Set<PulseGroup>(["budget", "warranty"]), store);
  assert.deepEqual([...readHiddenGroups(store)].sort(), ["budget", "warranty"]);
  mem.set("hisba-pulse-hidden", JSON.stringify(["x", "house"]));
  assert.deepEqual([...readHiddenGroups(store)], ["house"]);
});

test("الاختصارات: ما فيه شي افتراضيًا، ونحفظ اختيار المستخدم بترتيب ثابت", async () => {
  const { readShortcuts, writeShortcuts } = await import("../src/lib/pulse.ts");
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
  assert.deepEqual(readShortcuts(store), []);
  writeShortcuts(["shared", "house"], store);
  assert.deepEqual(readShortcuts(store), ["house", "shared"]);
  mem.set("hisba-pulse-shortcuts", "not json");
  assert.deepEqual(readShortcuts(store), []);
});

import { pulseSections } from "../src/lib/pulse.ts";
test("pulseSections: عدد المستعجل يطابق بطاقاته، وللعلم قسم منفصل مجمّع", () => {
  const mk = (key: string, group: "pays" | "settle" | "projects", tone: "danger" | "attention" | "calm") => ({ key, kind: "pay" as const, group, tone, name: key });
  const secs = pulseSections([mk("a", "pays", "attention"), mk("b", "projects", "attention"), mk("c", "pays", "calm"), mk("d", "settle", "calm")]);
  assert.equal(secs.length, 2);
  assert.equal(secs[0].urgent, true);
  assert.equal(secs[0].count, 2);
  assert.deepEqual(secs[0].groups.map((g) => g.group), ["pays", "projects"]);
  assert.equal(secs[1].count, 2);
  assert.deepEqual(secs[1].groups.map((g) => g.group), ["pays", "settle"]);
});

test("pulseTop: يعرض أهم ثلاث بطاقات والمستعجل أول، ويعد الباقي", async () => {
  const { pulseTop } = await import("../src/lib/pulse.ts");
  const mk = (key: string, tone: "danger" | "attention" | "calm", group: "pays" | "settle" | "budget") =>
    ({ key, kind: "pay", group, tone, name: key }) as import("../src/lib/pulse.ts").PulseItem;
  const items = [mk("a", "calm", "pays"), mk("b", "danger", "budget"), mk("c", "attention", "pays"), mk("d", "calm", "settle"), mk("e", "attention", "settle")];
  const top = pulseTop(items, 3);
  const keys = top.sections.flatMap((s) => s.groups.flatMap((g) => g.items.map((i) => i.key)));
  assert.equal(keys.length, 3);
  assert.equal(top.hidden, 2);
  assert.ok(top.sections[0].urgent);
  assert.deepEqual(new Set(keys), new Set(["b", "c", "e"]));
  assert.equal(pulseTop(items.slice(0, 2), 3).hidden, 0);
});

test("activeAccounts: الجاري فقط، آخر تعديل أول، والرقم الأهم صحيح", async () => {
  const { activeAccounts } = await import("../src/lib/pulse.ts");
  const ev = (o: Partial<import("../src/types/budget.ts").EventSummary>) => ({
    id: "x", name: "x", type: "trip", baseCurrency: "SAR", startDate: null, endDate: null, participantCount: 3,
    plannedTotal: 1000, actualTotal: 400, updatedAt: "2027-01-01T00:00:00Z", isOwner: true, archivedAt: null, ...o,
  }) as import("../src/types/budget.ts").EventSummary;
  const list = activeAccounts([
    ev({ id: "old", updatedAt: "2026-12-01T00:00:00Z" }),
    ev({ id: "new", updatedAt: "2027-01-02T00:00:00Z", actualTotal: 1100 }),
    ev({ id: "arch", archivedAt: "2027-01-01" }),
    ev({ id: "month", type: "monthly" }),
    ev({ id: "done", endDate: "2026-06-01" }),
  ], "2027-01-02");
  assert.deepEqual(list.map((a) => a.id), ["new", "old"]);
  assert.equal(list[0].label, "متجاوز");
  assert.equal(list[0].value, 100);
  assert.equal(list[1].label, "المتبقي");
  assert.equal(list[1].value, 600);
  assert.equal(list[1].pct, 40);
});
