import test from "node:test";
import assert from "node:assert/strict";
import {createEventBundle,createItem} from "../src/lib/factory.ts";
import {computeBalances,itemSplitIssue,money,participantNet,removeParticipantSafely,settleParticipantShare,spreadParticipantShare} from "../src/lib/accounting.ts";
import type {EventBundle} from "../src/types/budget.ts";

const owner={id:"o",displayName:"Owner",phoneNormalized:"",createdAt:""};
function trio():EventBundle{
 return createEventBundle(owner,{type:"trip",name:"t",baseCurrency:"SAR",participants:[{name:"B"},{name:"C"}]} as never);
}
const net=(b:EventBundle)=>Object.fromEntries(computeBalances(b).map(x=>[x.displayName,x.net]));
const sumNet=(b:EventBundle)=>computeBalances(b).reduce((a,x)=>a+money("SAR").toCents(x.net),0);
let n=0;const id=()=>"s"+(++n);

function withItems(){
 const b=trio();const [a,bb,c]=b.participants;
 const eq=createItem(b.event,{title:"hotel",categoryKey:"lodging",plannedAmount:1200,actualAmount:1200,status:"paid",paidByParticipantId:a.id});
 const amt=createItem(b.event,{title:"dinner",categoryKey:"food",plannedAmount:100,actualAmount:100,status:"paid",paidByParticipantId:bb.id});
 amt.splitRule={mode:"amount",shares:{[a.id]:20,[bb.id]:30,[c.id]:50}};
 const pct=createItem(b.event,{title:"car",categoryKey:"transport",plannedAmount:300,actualAmount:300,status:"paid",paidByParticipantId:a.id});
 pct.splitRule={mode:"percent",shares:{[a.id]:33.33,[bb.id]:33.33,[c.id]:33.34}};
 b.items=[eq,amt,pct];
 return {b,a,bb,c};
}

test("توزيع حصة المحذوف على الباقين: يختفي من البنود والأرصدة تبقى متوازنة",()=>{
 const {b,c}=withItems();
 assert.ok(participantNet(b,c.id)<0);
 const r=spreadParticipantShare(b,c.id);
 assert.equal(r.mode,"deleted");
 assert.ok(!r.bundle.participants.some(p=>p.id===c.id));
 for(const i of r.bundle.items)assert.equal(itemSplitIssue(i,r.bundle.participants),null,i.title);
 assert.equal(sumNet(r.bundle),0);
 const x=net(r.bundle);
 // الفندق 1200 بين اثنين، العشاء: 50 توزعت 20:30، السيارة 33.34% توزعت بالتساوي
 assert.equal(x.Owner,600+(-40)+150);
 assert.equal(x.B,-600+40-150);
});

test("المحذوف الذي دفع بندًا يبقى بحصة صفر وتبقى مدفوعاته",()=>{
 const b=trio();const [a,,c]=b.participants;
 const i=createItem(b.event,{title:"taxi",categoryKey:"transport",plannedAmount:90,actualAmount:90,status:"paid",paidByParticipantId:c.id});
 b.items=[i];
 const r=spreadParticipantShare(b,c.id);
 assert.equal(r.mode,"retired");
 assert.equal(sumNet(r.bundle),0);
 // دفع 90 وحصته صارت عند الباقين: له 90
 assert.equal(net(r.bundle).C,90);
 assert.equal(net(r.bundle)[a.displayName],-45);
 // يختفي من قائمة المشاركين ويبقى في الحسابات
 assert.ok(r.bundle.participants.find(p=>p.id===c.id)?.removedAt);
 assert.ok(!r.bundle.participants.find(p=>p.id===a.id)?.removedAt);
});

test("تسجيل حصته كمدفوعة: تحويلات مؤكدة تصفّي رصيده دون تغيير حسابات الباقين بينهم",()=>{
 const {b,c}=withItems();
 const before=net(b);
 const r=settleParticipantShare(b,c.id,id)!;
 assert.ok(r);
 assert.equal(r.mode,"retired");
 assert.equal(r.amount,-before.C);
 assert.ok(r.bundle.settlements.every(s=>s.confirmation==="confirmed"));
 const after=net(r.bundle);
 assert.equal(after.C,0);
 assert.equal(sumNet(r.bundle),0);
 // الدائنون استلموا ما عليه: مجموع رصيد الباقين نقص بنفس المبلغ
 assert.equal(money("SAR").toCents(after.Owner+after.B),money("SAR").toCents(before.Owner+before.B+before.C));
});

test("تسجيلها مدفوعة غير متاح لمن ما عليه شيء",()=>{
 const b=trio();const [,,c]=b.participants;
 assert.equal(settleParticipantShare(b,c.id,id),null);
});

test("إبقاؤها معلّقة: نفس الحذف الآمن الحالي",()=>{
 const {b,c}=withItems();
 const before=net(b);
 const r=removeParticipantSafely(b,c.id);
 assert.equal(r.mode,"retired");
 assert.deepEqual(net(r.bundle),before);
});
