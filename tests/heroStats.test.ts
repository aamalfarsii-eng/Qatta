import { test } from "node:test";
import assert from "node:assert/strict";
import { daysLabel, focusFigure, focusIndex, whenLabel } from "../src/lib/heroStats.ts";
import { alertsByEvent, type Alert } from "../src/lib/alerts.ts";

const today = "2026-12-17";
const ev = (startDate: string | null, endDate: string | null, updatedAt = "2026-12-01") => ({ startDate, endDate, updatedAt });

test("البطاقة تبدأ بالجاري ثم أقرب قادم ثم آخر تحديث", () => {
  const old = ev("2026-01-01", "2026-01-03", "2026-12-16");
  assert.equal(focusIndex([old, ev("2026-12-20", null), ev("2026-12-15", "2026-12-20")], today), 2);
  assert.equal(focusIndex([old, ev("2027-02-01", null), ev("2026-12-20", null)], today), 2);
  assert.equal(focusIndex([ev(null, null, "2026-12-02"), old, ev(null, null, "2026-12-05")], today), 1);
  assert.equal(focusIndex([], today), -1);
});
test("حدث بيوم واحد بلا نهاية لا يبقى جاريًا للأبد", () => {
  assert.equal(whenLabel(ev(today, null), today), "الآن");
  assert.equal(whenLabel(ev("2026-01-01", null), today), null);
});
test("موعد العنصر", () => {
  assert.equal(whenLabel(ev("2026-12-15", today), today), "الآن");
  assert.equal(whenLabel(ev("2026-12-24", null), today), "بعد 7 أيام");
  assert.equal(whenLabel(ev("2026-01-01", "2026-01-03"), today), "انتهى موعده");
  assert.equal(whenLabel(ev(null, null), today), null);
});
test("الرقم الكبير: متبقٍ أو تجاوز أو مصروف بلا ميزانية", () => {
  assert.deepEqual(focusFigure({ plannedTotal: 1000, actualTotal: 250 }), { kind: "left", amount: 750, pct: 25 });
  assert.deepEqual(focusFigure({ plannedTotal: 1000, actualTotal: 1027 }), { kind: "over", amount: 27, pct: 100 });
  assert.deepEqual(focusFigure({ plannedTotal: 1500, actualTotal: 1500 }), { kind: "left", amount: 0, pct: 100 });
  assert.deepEqual(focusFigure({ plannedTotal: 0, actualTotal: 90 }), { kind: "spent", amount: 90, pct: 0 });
  // صافي الاسترجاع قد يكون سالبًا: المتبقي يزيد والشريط لا ينقلب
  assert.deepEqual(focusFigure({ plannedTotal: 100, actualTotal: -20 }), { kind: "left", amount: 120, pct: 0 });
});
test("كل تنبيه يظهر في سطر حدثه", () => {
  const a = (eventId: string, kind: Alert["kind"]): Alert => ({ eventId, kind, name: "", text: "", currency: "SAR", amount: 1 });
  const m = alertsByEvent([a("1", "overdue"), a("2", "over"), a("1", "over")]);
  assert.deepEqual(m.get("1")?.map((x) => x.kind), ["overdue", "over"]);
  assert.equal(m.get("2")?.length, 1);
  assert.equal(m.get("3"), undefined);
});
test("صياغة الأيام", () => {
  assert.equal(daysLabel(1), "بكرة");
  assert.equal(daysLabel(7), "بعد 7 أيام");
  assert.equal(daysLabel(20), "بعد 20 يومًا");
});
