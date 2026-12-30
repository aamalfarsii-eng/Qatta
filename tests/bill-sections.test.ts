import { test } from "node:test";
import assert from "node:assert/strict";
import { billIdsOf, billPlaces, billsByMonth, personalBills, warrantyBills } from "../src/lib/billSections.ts";
import type { Bill } from "../src/lib/bills.ts";
import type { EventSummary } from "../src/types/budget.ts";

const bill = (id: string, date: string, until = "") => ({ id, date, vendor: id, products: [{ name: "x", serial: "", until }] }) as unknown as Bill;
const A = "2026-AAAAAAA", B = "2026-BBBBBBB", C = "2026-CCCCCCC", D = "2026-DDDDDDD";
const ev = (name: string, type: string, billIds?: string[]) => ({ id: name, name, type, billIds }) as unknown as EventSummary;
const bills = [bill(A, "2026-12-01", "2027-06-01"), bill(B, "2026-12-09", "2026-01-01"), bill(C, "2026-11-01", "2027-01-05")];

test("كل فاتورة تظهر في قسمها، والموزعة تحت كل وجهة", () => {
  const events = [ev("بيت", "project", [A, D]), ev("سفرة", "trip", [A, C]), ev("شقة", "monthly"), ev("فارغ", "project", [])];
  const p = billPlaces(bills, events, true);
  assert.deepEqual(p.map((x) => [x.place.name, x.total, x.bills.map((b) => b.id)]), [["بيت", 2, [A]]]);
  assert.deepEqual(billPlaces(bills, events, false).map((x) => x.bills.map((b) => b.id)), [[A, C]]);
  assert.deepEqual(personalBills(bills, events).map((b) => b.id), [B]);
});
test("أرقام الفواتير من ملاحظات البنود بلا تكرار، والضمان الأقرب أولًا، والأشهر الأحدث أولًا", () => {
  assert.deepEqual(billIdsOf([{ notes: `فاتورة · ${A} #${"a".repeat(24)}` }, { notes: `فاتورة · ${A}` }, { notes: "عادي" }, { notes: null }]), [A]);
  assert.deepEqual(warrantyBills(bills, "2026-12-30").map((b) => b.id), [C, A, B]);
  assert.deepEqual(billsByMonth(bills).map((m) => [m.key, m.bills.length]), [["2026-12", 2], ["2026-11", 1]]);
});
