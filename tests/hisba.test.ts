import test from 'node:test';
import assert from 'node:assert/strict';
import { explicitDraft, startQuickAdd, takeQuickAdd } from '../src/lib/quickAdd.ts';

test("اختيار المصروف والمخطط والاسترجاع مستقل عن تاريخ الرحلة", () => {
  for (const intent of ["paid","planned","refund"] as const) {
    startQuickAdd({ eventId: "abha", kind: "manual", amount: 100, intent });
    const q = takeQuickAdd("abha");
    assert.ok(q?.kind==="manual" && q.intent===intent);
    const d = explicitDraft(q.amount, q.intent);
    assert.equal(d.status, intent==="planned" ? "planned" : "paid");
    assert.equal(d.actualAmount, intent==="planned" ? undefined : intent==="refund" ? -100 : 100);
    assert.equal(d.plannedAmount, intent==="refund" ? 0 : 100);
    assert.equal(takeQuickAdd("abha"),null);
  }
  assert.equal(explicitDraft(null,"paid").status,"paid");
  assert.equal(explicitDraft(null,"refund").refundIntent,true);
});

import { availableParts, budgetParts } from '../src/lib/accounting.ts';
import { buildDemoDb } from '../src/lib/demo.ts';
import { pulseCounts, type PulseItem } from '../src/lib/pulse.ts';
import { invoiceQuery } from '../src/lib/bills.ts';
import { parseAmountInput } from '../src/lib/format.ts';

test("تفصيل ميزانية أبها والوفر لا يغير المدفوع ولا يتكرر", () => {
  const trip=Object.values(buildDemoDb().bundles).find(b=>b.event.type==="trip")!;
  const parts=budgetParts(trip);
  assert.deepEqual(availableParts(parts,"SAR",false),{available:690,unspent:1770,held:30});
  for (const include of [true,false,true]) {
    const v=availableParts(parts,"SAR",include);
    assert.equal(v.available,include?720:690);
    assert.equal(v.available+v.held+parts.planned+parts.reserve+parts.paid+parts.booked,6600);
  }
  assert.equal(availableParts({...parts,rest:-300,free:0},"SAR",true).available,0);
});
test("بحث الفاتورة بالأرقام والتشكيل والنص والتاريخ",()=>{
  const fields=["001","أكواب","متجر المنزل","2026-12-18","1200.5"];
  for (const q of ["001","٠٠١","۰۰۱","اكْوَاب","منز","متجر  المنزل","٢٠٢٦-١٢","١٬٢٠٠٫٥"]) assert.ok(invoiceQuery(q)(fields), q);
  assert.equal(invoiceQuery("٠٠٢")(fields),false);
  assert.equal(parseAmountInput("١٬٢٠٠٫٥"),1200.5);
  assert.equal(parseAmountInput("۱۲٫۲۵"),12.25);
  assert.equal(parseAmountInput("-١٢"),-12);
  assert.equal(parseAmountInput("1,200"),null);
});
test("الفئات تجمع التحويلات والمهام ولا تجمع أيام الضمان",()=>{
 const items=[{group:"pays",kind:"pay"},{group:"projects",kind:"review",count:1},{group:"pays",kind:"pay"},{group:"settle",kind:"settle",count:2},{group:"warranty",kind:"warranty",count:12}] as PulseItem[];
 assert.deepEqual(pulseCounts(items),[["pays",2],["projects",1],["settle",2],["warranty",1]]);
});

import { projectReport } from '../src/lib/projectReport.ts';
import { splitCentsByWeight } from '../src/lib/accounting.ts';
test("بعد أقرب دفعة، لا نخصم بقية الدفعات مرتين",()=>{
 const project=Object.values(buildDemoDb().bundles).find(b=>b.event.type==="project")!;
 const r=projectReport(project);
 assert.equal(r.afterNext,25650);
 assert.equal(r.totals.remainingBudget,45650);
 assert.equal(r.due(r.next!),20000);
 assert.equal((r.totals.actualTotal/r.totals.plannedWithContingency*100).toFixed(1),"46.3");
});
test("أيام وحصص للعائلة دون تغيير حصة العضو الأصلية",()=>{
 const parts=splitCentsByWeight(10001,[{id:"family",weight:2.5*2},{id:"one",weight:1},{id:"away",weight:0}]);
 assert.equal(parts.get("family"),8334);
 assert.equal(parts.get("one"),1667);
 assert.equal(parts.get("away"),0);
});
