import { test } from "node:test";
import assert from "node:assert/strict";
import { dashboardAlerts, dueInfo, warrantyKey } from "../src/lib/alerts.ts";
import { buildDemoDb } from "../src/lib/demo.ts";
import type { EventSummary } from "../src/types/budget.ts";

test("H5: الدفعة القريبة تُحتسب، والبنود بلا موعد صريح لا تصير تنبيهًا", () => {
  const db = buildDemoDb();
  const project = Object.values(db.bundles).find((b) => b.event.type === "project")!;
  const trip = Object.values(db.bundles).find((b) => b.event.type === "trip")!;
  const d = dueInfo(project);
  assert.ok(d);
  assert.equal(d!.soon, 1);
  assert.equal(d!.overdue, 0);
  assert.equal(d!.amount, 20000);
  assert.equal(dueInfo(trip), undefined); // التلفريك بعد 15 يومًا
});

test("H5: الدفعة المتأخرة تتقدم على التجاوز", () => {
  const base = { type: "trip", baseCurrency: "SAR", startDate: null, endDate: null, participantCount: 1, updatedAt: "", isOwner: true, archivedAt: null } as const;
  const events: EventSummary[] = [
    { ...base, id: "a", name: "تجاوز", plannedTotal: 100, actualTotal: 130 },
    { ...base, id: "b", name: "متأخر", plannedTotal: 100, actualTotal: 0, due: { overdue: 2, soon: 0, amount: 50, next: "2020-01-01" } },
    { ...base, id: "c", name: "مؤرشف", plannedTotal: 100, actualTotal: 500, archivedAt: "2026-01-01" },
  ];
  const a = dashboardAlerts(events);
  assert.deepEqual(a.map((x) => x.kind), ["overdue", "over"]);
  assert.equal(a[1].amount, 30);
  assert.equal(a[0].text, "2 دفعات متأخرة");
});

test("warrantyAlerts lists warranties ending within 30 days", async () => {
  const { warrantyAlerts } = await import("../src/lib/alerts.ts");
  const bills = [
    { id: "b1", vendor: "إكسترا", products: [{ name: "ثلاجة", until: "2026-12-30" }, { name: "قديم", until: "2026-12-01" }, { name: "بعيد", until: "2027-06-01" }, { name: "", until: "" }] },
    { id: "b2", vendor: "جرير", products: [{ name: "", until: "2026-12-20" }] },
  ];
  const out = warrantyAlerts(bills, "2026-12-17");
  assert.deepEqual(out.map((a) => [a.billId, a.product, a.days]), [["b2", "منتج", 3], ["b1", "ثلاجة", 13]]);
});

test("ضمان الفاتورة في الجرس: نفس الضمان له نفس العلامة، وتغيير تاريخه تنبيه جديد", () => {
  const w = { billId: "B1", product: "غسالة", until: "2027-01-10" };
  assert.equal(warrantyKey(w), warrantyKey({ ...w }));
  assert.notEqual(warrantyKey(w), warrantyKey({ ...w, until: "2028-01-10" }));
});
