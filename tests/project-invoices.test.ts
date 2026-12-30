import { test } from "node:test";
import assert from "node:assert/strict";
import { groupInvoices, invoiceBody, isInvoiceRow, projectInvoices, readInvoice, removedBody, searchInvoices, type InvoiceRow } from "../src/lib/projectInvoices.ts";
import { receiptMarker } from "../src/lib/receiptReview.ts";
import { finishedByItself, isFinished } from "../src/lib/finished.ts";
import type { EventBundle, EventSummary } from "../src/types/budget.ts";

const item = (id: string, notes: string | null, amount: number, more = {}) => ({ id, eventId: "e", title: "بند " + id, notes, currency: "SAR", exchangeRate: 1, plannedAmount: amount, actualAmount: amount, status: "paid", vendor: "ساكو", dueDate: "2026-12-03", ...more });
const bundle = (items: unknown[]) => ({ event: { id: "e", type: "project", baseCurrency: "SAR", phases: [{ id: "p1", title: "الأساسات" }, { id: "p2", title: "التشطيب" }] }, items, participants: [], categories: [], settlements: [] }) as unknown as EventBundle;
const row = (body: string, more = {}): InvoiceRow => ({ id: "r", title: "فاتورة · ساكو", body, attachment: "e/x.jpg", updated_at: "2026-12-04", ...more });

test("بنود الفاتورة الواحدة تجتمع مع أصلها، والمصروف اليدوي لا يدخل", async () => {
  const bill = { id: "2026-ABCDEFG", vendor: "ساكو", ref: "INV-77", date: "2026-12-03", receipt: "", hash: "" };
  const mark = await receiptMarker(bill, "e");
  // الفاتورة نفسها أُدخلت من جهاز آخر برقم داخلي مختلف وبصمة واحدة
  const twin = await receiptMarker({ ...bill, id: "2026-ZZZZZZZ" }, "e");
  const body = invoiceBody(mark, { ...bill, amount: "150", currency: "SAR", folder: "الملف الأزرق", products: [{ name: "دريل", serial: "SN9", until: "2027-12-03", price: "150" }] });
  const list = projectInvoices(bundle([item("1", mark, 100, { phaseId: "p1" }), item("2", twin, 50, { phaseId: "p2" }), item("3", "رقم الحجز 5", 900), item("4", null, 10)]), [row(body)]);
  assert.equal(list.length, 1);
  assert.equal(list[0].total, 150);
  assert.equal(list[0].row?.attachment, "e/x.jpg");
  assert.equal(list[0].info?.ref, "INV-77");
  for (const q of ["inv77", "الازرق", "sn9", "التشطيب", "بند 2"]) assert.equal(searchInvoices(list, q, [{ id: "p2", title: "التشطيب" }]).length, 1, q);
  assert.equal(searchInvoices(list, "جرير").length, 0);
  const byPhase = groupInvoices(list, "phase", "SAR", ["p1", "p2"]);
  assert.deepEqual(byPhase.map((g) => [g.key, g.total]), [["p1", 100], ["p2", 50]]);
});

test("أصل بلا بنود يبقى ظاهرًا، والمُزال لا يظهر ولا يختلط بالتوثيق", () => {
  const body = invoiceBody("فاتورة · 2026-ABCDEFG", { vendor: "ساكو", date: "2026-11-01", products: [] });
  const [only] = projectInvoices(bundle([]), [row(body)]);
  assert.equal(only.vendor, "ساكو");
  assert.equal(only.date, "2026-11-01");
  assert.equal(projectInvoices(bundle([]), [row(removedBody(body))]).length, 0);
  assert.ok(isInvoiceRow({ body }) && isInvoiceRow({ body: removedBody(body) }));
  assert.ok(!isInvoiceRow({ body: "فاتورة من المقاول" }));
});

test("نص السجل لا يتجاوز حد القاعدة ويبقى مقروءًا", () => {
  const body = invoiceBody("فاتورة · 2026-ABCDEFG", { vendor: "س".repeat(400), products: Array.from({ length: 200 }, () => ({ name: "ص".repeat(190), serial: "", until: "" })) });
  assert.ok(body.length <= 8000);
  assert.ok(readInvoice(body)!.products.length > 5);
  assert.equal(readInvoice("فاتورة · 2026-ABCDEFG"), null);
});

const sum = (x: Partial<EventSummary>) => ({ type: "trip", startDate: null, endDate: null, archivedAt: null, ...x }) as EventSummary;
test("المنتهي يُعرف وحده: الموعد والتسوية للحدث، والاكتمال للمشروع", () => {
  const day = "2026-12-30";
  assert.ok(isFinished(sum({ endDate: "2026-12-29" }), day));
  assert.ok(!isFinished(sum({ endDate: day }), day));
  assert.ok(!isFinished(sum({ endDate: "2026-12-01", unsettled: 2 }), day), "عليه تحويلات");
  assert.ok(!isFinished(sum({ endDate: "2026-12-01", due: { overdue: 1, soon: 0, amount: 5, next: null } }), day), "عليه دفعة");
  assert.ok(!isFinished(sum({ startDate: "2026-12-01" }), day), "سفرة بلا نهاية");
  assert.ok(isFinished(sum({ type: "party", startDate: "2026-12-01" }), day));
  const st = { restricted: false, progress: 100, late: 0, review: 0, mine: [] };
  assert.ok(isFinished(sum({ type: "project", projectStats: st }), day));
  assert.ok(!isFinished(sum({ type: "project", projectStats: { ...st, progress: 90 }, endDate: "2026-01-01" }), day));
  assert.ok(!isFinished(sum({ type: "project", projectStats: st, running: { income: 0, expenses: 0, net: 0, totalNet: 0 } }), day), "مشروع قائم له دخل");
  assert.ok(isFinished(sum({ type: "monthly", archivedAt: "2026-12-01" }), day), "ما أُخفي قديمًا لا يضيع");
  assert.ok(!finishedByItself(sum({ archivedAt: "2026-12-01" }), day));
});
