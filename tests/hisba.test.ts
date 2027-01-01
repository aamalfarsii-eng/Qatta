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

import { spendingPreview, daysToPayday } from "../src/lib/spendingPreview.ts";
import { priceHistory } from "../src/lib/priceHistory.ts";
import type { Bill } from "../src/lib/bills.ts";
test("المتاح والشراء ونهاية الشهر لا يكررون الخصم",()=>{
  const original=spendingPreview(8000-3500-1200,0,1000,15,0,"SAR");
  assert.equal(original.daily,153.33);
  assert.equal(original.available,2300);
  assert.equal(spendingPreview(3300,0,1000,15,1500,"SAR").after,800);
  assert.equal(spendingPreview(2300,0,0,15,1500,"SAR").after,800);
  assert.equal(spendingPreview(3300,100,1000,15,2500,"SAR").daily,0);
  assert.equal(daysToPayday(31,31,28,31),28);
  assert.equal(daysToPayday(12,31,28,27),15);
  assert.equal(daysToPayday(30,30,31,null),1);
});
test("سعر الوحدة بعملة واحدة ونفس الرمز فقط",()=>{
 const row=(id:string,price:string,currency="SAR",barcode="12")=>({id,date:"2026-12-0"+id,vendor:"سوق",currency,products:[{name:"أرز",price,qty:"٢",barcode}]}) as Bill;
 const history=priceHistory([row("1","12"),row("2","18"),row("3","99","USD"),row("4","50","SAR","15")],"ارز");
 assert.equal(history.length,1);
 assert.deepEqual(history[0].entries.map(e=>e.price),[9,6]);
});

import { personalStatement, finalReport } from "../src/lib/tripReport.ts";
test("كشف الفرد لا يضم أسماء الآخرين أو الإجماليات ولا يُصدر عند نقص الحساب",()=>{
 const trip=Object.values(buildDemoDb().bundles).find(b=>b.event.type==="trip")!;
 const report=finalReport(trip);
 const [p,...others]=report.people;
 const data=personalStatement(report,p.participantId)!;
 assert.equal(data.net,p.net);
 assert.equal(data.paid-data.cost+data.transferred,data.net);
 for(const other of others) assert.ok(!JSON.stringify(data).includes(other.name));
 assert.ok(!("total" in data));
 assert.equal(personalStatement({...report,skipped:1},p.participantId),null);
});

import { acceptanceLink, withPayment } from "../src/lib/acceptance.ts";
import { reportTotals, type ReportGroup } from "../src/lib/billReport.ts";
test("مرجع المحضر اختياري وفكه لا يمس نص المحضر",()=>{
 const id="12345678-1234-1234-1234-123456789000";
 const notes="تم الاستلام\nملاحظات الزيارة";
 const link=acceptanceLink(withPayment(notes,id));
 assert.deepEqual(link,{id,notes});
 assert.equal(withPayment(link.notes,""),notes);
 assert.equal(acceptanceLink(notes).notes,notes);
});
test("الفاتورة الموزعة لها حد بقيمتها الأصلية ولا تسقط الحصص الجزئية",()=>{
 const group=(amount:number,currency="SAR"):ReportGroup=>({currency,title:"a",rows:[{id:"1",vendor:"v",date:null,what:"p",amount,original:100}]});
 assert.deepEqual(reportTotals([group(100),group(100),group(26,"USD")]),[["SAR",100],["USD",26]]);
 assert.deepEqual(reportTotals([group(35),group(35)]),[["SAR",70]]);
});
