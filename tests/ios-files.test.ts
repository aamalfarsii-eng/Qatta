import { test } from "node:test";
import assert from "node:assert/strict";

// حسبة المثبتة على الآيفون: التنزيل يفتح قائمة المشاركة ولا يترك التطبيق
test("تنزيل الملف في الآيفون المثبت يصير مشاركة", async () => {
  const g = globalThis as Record<string, unknown>;
  const shared: File[] = [];
  let opened = 0;
  class A { href = "blob:x"; name = "تقرير.xlsx"; hasAttribute() { return true; } getAttribute() { return this.name; } click() { opened++; } }
  g.HTMLAnchorElement = A;
  g.window = {};
  g.document = { addEventListener() {} };
  Object.defineProperty(g, "navigator", { configurable: true, value: { userAgent: "iPhone", standalone: true, canShare: () => true, share: async (d: { files: File[] }) => { shared.push(...d.files); } } });
  const realFetch = g.fetch;
  g.fetch = async () => ({ blob: async () => new Blob(["1"], { type: "text/csv;charset=utf-8" }) });
  const { installIosFiles } = await import("../src/lib/iosFiles.ts");
  installIosFiles();
  new A().click();
  await new Promise((r) => setTimeout(r, 10));
  g.fetch = realFetch;
  assert.equal(opened, 0);
  assert.deepEqual(shared.map((f) => [f.name, f.type]), [["تقرير.xlsx", "text/csv"]]);
});
