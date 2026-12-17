import { test } from "node:test";
import assert from "node:assert/strict";
import { vendorKey, projectReport } from "../src/lib/projectReport.ts";
import { buildDemoDb } from "../src/lib/demo.ts";

test("H6: الأخطاء الإملائية الشائعة لا تصنع جهة جديدة", () => {
  assert.equal(vendorKey("مؤسسة  البناء "), vendorKey("موسسة البناء"));
  assert.equal(vendorKey("شركة الإنشاءات"), vendorKey("شركه الانشاءات"));
  assert.equal(vendorKey("ACME Co"), vendorKey("acme co"));
  assert.notEqual(vendorKey("مؤسسة البناء"), vendorKey("مؤسسة الكهرباء"));
});

test("H6: البنود بأسماء متقاربة تُجمع تحت الاسم الأكثر استخدامًا", () => {
  const db = buildDemoDb();
  const p = Object.values(db.bundles).find((b) => b.event.type === "project")!;
  p.items[1].vendor = "مؤسسة البناء (مثال)";
  p.items[2].vendor = "موسسة  البناء (مثال)";
  const v = projectReport(p).vendors.find((x) => x.name === "مؤسسة البناء (مثال)")!;
  assert.equal(v.items.length, 3);
});
