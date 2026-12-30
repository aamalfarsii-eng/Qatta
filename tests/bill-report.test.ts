import { test } from "node:test";
import assert from "node:assert/strict";
import { billGroupsCsv, billGroupsPrintHtml, placeGroups, reportTotals } from "../src/lib/billReport.ts";
import type { Bill } from "../src/lib/bills.ts";
import type { EventSummary } from "../src/types/budget.ts";

const b = (id: string, vendor: string, total: number) => ({ id, vendor, date: "2026-12-02", total, what: "حديد" });
const places = [
  { name: "بيت", baseCurrency: "SAR", bills: [b("1", "ساكو", 100.1), b("2", "=x", 50.2)] },
  { name: "شاليه", baseCurrency: "USD", bills: [b("1", "ساكو", 30)] },
  { name: "فارغ", baseCurrency: "SAR" },
] as unknown as EventSummary[];
const mine = [{ id: "1", ref: "INV7", folder: "الأزرق", products: [{ name: "x", serial: "", until: "2027-01-01" }] }] as unknown as Bill[];

test("كل مشروع بفواتيره ومجموعه، حتى ما ليس على الجهاز", () => {
  const g = placeGroups(places, mine, "2026-12-30");
  assert.deepEqual(g.map((x) => [x.title, x.rows.length]), [["بيت", 2], ["شاليه", 1]]);
  assert.deepEqual(reportTotals(g), [["SAR", 150.3], ["USD", 30]]);
  const csv = billGroupsCsv(g, "المشروع");
  assert.ok(csv.startsWith("\uFEFFالمشروع,المتجر"));
  assert.ok(csv.includes("بيت,ساكو,2026-12-02,100.1,SAR,حديد,2027-01-01,INV7,الأزرق"));
  assert.ok(csv.includes("بيت,'=x"));
  assert.ok(csv.includes("مجموع بيت,,,150.3,SAR"));
  const html = billGroupsPrintHtml(g, "تقرير", "2026-12-30");
  assert.ok(html.includes("<h2>بيت</h2>") && html.includes("<h2>شاليه</h2>"));
  assert.ok(html.includes("عدد الفواتير: 2"), "الفاتورة الموزعة تُعد مرة");
  assert.ok(html.includes("150.3 SAR · 30 USD"));
});
