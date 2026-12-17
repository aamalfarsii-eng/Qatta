import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell, tableCsv, tablePrintHtml } from "../src/lib/tableExport.ts";

test("CSV: BOM وحماية المعادلات والاقتباس", () => {
  assert.equal(csvCell("=SUM(A1)"), "'=SUM(A1)");
  assert.equal(csvCell("-12.5"), "-12.5");
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  const csv = tableCsv(["الشهر", "الدخل"], [["يناير", 1500]]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.equal(csv.split("\r\n")[1], "يناير,1500");
});

test("صفحة الطباعة: الاتجاه حسب اللغة والتهريب والمجموع", () => {
  const ar = tablePrintHtml({ title: "تقرير <1>", head: ["أ"], rows: [["x&y"]], foot: ["المجموع"] });
  assert.match(ar, /dir="rtl"/);
  assert.match(ar, /تقرير &lt;1&gt;/);
  assert.match(ar, /x&amp;y/);
  assert.match(ar, /<tfoot>/);
  assert.match(tablePrintHtml({ title: "R", head: ["a"], rows: [], lang: "en" }), /dir="ltr"/);
});
