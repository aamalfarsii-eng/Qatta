import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mapsLink,
  normalizeTravelPlan,
  planItemsToExpenses,
  planTotal,
  riyadhToday,
  safeUrl,
  splitByCategory,
  stayLink,
  uniquePlaces,
  withCoords,
} from "../src/lib/travelPlan.ts";
import { createEventBundle } from "../src/lib/factory.ts";

const raw = {
  summary: "  رحلة   هادية لإسطنبول ",
  fixed: [
    { title: "طيران الرياض إسطنبول", categoryKey: "transport", amount: 3200.456, place: null, sourceName: "Skyscanner", sourceUrl: "https://www.skyscanner.net/x", note: null },
    { title: "", categoryKey: "food", amount: 50 },
    { title: "سالب", categoryKey: "food", amount: -10, sourceUrl: "javascript:alert(1)" },
  ],
  days: [
    { day: 2, date: "2027-01-11", title: "السلطان أحمد", items: [{ title: "دخول آيا صوفيا", categoryKey: "activities", amount: 200, place: "Hagia Sophia", sourceName: null, sourceUrl: "ftp://x", note: null }] },
    { day: 1, date: "11/1", title: "", items: [{ title: "عشاء", categoryKey: "weird", amount: 300, place: "Karaköy", sourceName: null, sourceUrl: null, note: "حجز مسبق" }] },
  ],
  tips: ["خذ بطاقة إسطنبول", "", 5],
};

test("normalizeTravelPlan: ينظف ويرتب ويثبت العملة والتاريخ", () => {
  const p = normalizeTravelPlan(raw, { currency: "SAR", today: "2026-12-13" });
  assert.equal(p.summary, "رحلة هادية لإسطنبول");
  assert.equal(p.currency, "SAR");
  assert.equal(p.checkedOn, "2026-12-13");
  assert.equal(p.fixed.length, 2); // السالب يصير صفر بس يبقى، الفاضي ينحذف
  assert.equal(p.fixed[0].amount, 3200.46);
  assert.equal(p.fixed[1].amount, 0);
  assert.equal(p.fixed[1].sourceUrl, null);
  assert.deepEqual(p.days.map((d) => d.day), [1, 2]);
  assert.equal(p.days[0].date, null);
  assert.equal(p.days[0].title, "اليوم 1");
  assert.equal(p.days[0].items[0].categoryKey, "supplies");
  assert.equal(p.days[1].items[0].sourceUrl, null);
  assert.deepEqual(p.tips, ["خذ بطاقة إسطنبول"]);
});

test("normalizeTravelPlan: يشيل التصنيفات المستبعدة ويتحمل المدخلات الخربانة", () => {
  const p = normalizeTravelPlan(raw, { currency: "SAR", today: "2026-12-13", skip: ["transport"] });
  assert.ok(p.fixed.every((i) => i.categoryKey !== "transport"));
  const empty = normalizeTravelPlan(null, { currency: "USD", today: "2026-12-13" });
  assert.deepEqual(empty.days, []);
  assert.equal(planTotal(empty), 0);
});

test("splitByCategory والمجموع من الأسعار الحقيقية", () => {
  const p = normalizeTravelPlan(raw, { currency: "SAR", today: "2026-12-13" });
  assert.equal(planTotal(p), 3700.46);
  const split = splitByCategory(p);
  assert.equal(split[0].categoryKey, "transport");
  assert.equal(split.reduce((s, x) => s + x.amount, 0), 3700.46);
  assert.ok(split.every((x) => x.amount > 0));
});

test("الأماكن والإحداثيات والروابط", () => {
  const p = normalizeTravelPlan(raw, { currency: "SAR", today: "2026-12-13" });
  assert.deepEqual(uniquePlaces(p).map((x) => x.name), ["Karaköy", "Hagia Sophia"]);
  const q = withCoords(p, new Map([["Hagia Sophia", { lat: 41.0086, lng: 28.9802 }]]));
  const hs = q.days[1].items[0].place!;
  assert.equal(hs.lat, 41.0086);
  assert.match(mapsLink(hs, "إسطنبول"), /query=41\.0086%2C28\.9802$/);
  assert.match(mapsLink(q.days[0].items[0].place!, "إسطنبول"), /query=Karak/);
  assert.equal(safeUrl("https://a.com/b"), "https://a.com/b");
  assert.equal(safeUrl("data:text/html,x"), null);
});

test("planItemsToExpenses: بنود مخططة بعملة الحدث مع المصدر والتاريخ", () => {
  const ev = createEventBundle({ id: "owner" } as never, { name: "إسطنبول", type: "trip", baseCurrency: "SAR" }).event;
  const p = normalizeTravelPlan(raw, { currency: "SAR", today: "2026-12-13" });
  const items = planItemsToExpenses(ev, p, ["f0", "f1", "d0-0"]);
  assert.equal(items.length, 2); // f1 مبلغه صفر
  assert.equal(items[0].status, "planned");
  assert.equal(items[0].plannedAmount, 3200.46);
  assert.equal(items[0].currency, "SAR");
  assert.match(items[0].notes!, /Skyscanner/);
  assert.match(items[0].notes!, /2026-12-13/);
  assert.equal(items[1].vendor, "Hagia Sophia");
  assert.match(items[1].notes!, /اليوم 2/);
});

test("riyadhToday", () => {
  assert.equal(riyadhToday(new Date("2026-12-13T22:30:00Z")), "2026-12-14");
});

test("دقة السعر: بلا مصدر يبقى تقديرًا، والقيمة الغريبة تُهمل", () => {
  const item = (x: object) => ({ title: "فندق", categoryKey: "lodging", amount: 900, place: "Blue Hotel", ...x });
  const p = normalizeTravelPlan({ summary: "", days: [], tips: [], fixed: [item({ priceKind: "dated", sourceUrl: "https://a.com/x" }), item({ priceKind: "dated" }), item({ priceKind: "sure" })] }, { currency: "SAR", today: "2026-12-31" });
  assert.deepEqual(p.fixed.map((i) => i.priceKind), ["dated", "estimate", undefined]);
  const stay = { startDate: "2027-02-10", endDate: "2027-02-13", travelers: 3 };
  const u = new URL(stayLink(p.fixed[0], "إسطنبول", stay, "SAR")!);
  assert.deepEqual(["ss", "checkin", "checkout", "group_adults", "no_rooms"].map((k) => u.searchParams.get(k)), ["Blue Hotel إسطنبول", "2027-02-10", "2027-02-13", "3", "2"]);
  assert.equal(stayLink(p.fixed[0], "إسطنبول", { ...stay, endDate: "" }, "SAR"), null);
});
