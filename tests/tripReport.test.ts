import test from "node:test";
import assert from "node:assert/strict";
import {createEventBundle,createItem} from "../src/lib/factory.ts";
import {computeBalances} from "../src/lib/accounting.ts";
import {finalReport,finalReportTable} from "../src/lib/tripReport.ts";

const owner={id:"o",displayName:"Owner",phoneNormalized:"",createdAt:""};

test("التقرير الختامي: نصيب كل مشارك لكل قسم يطابق القطة",()=>{
 const b=createEventBundle(owner,{type:"trip",name:"t",baseCurrency:"SAR",participants:[{name:"B"},{name:"C"}]} as never);
 const [a,bb,c]=b.participants;
 const food=createItem(b.event,{title:"عشاء",categoryKey:"food",plannedAmount:90,actualAmount:90,status:"paid",paidByParticipantId:a.id});
 const hotel=createItem(b.event,{title:"فندق",categoryKey:"lodging",plannedAmount:300,actualAmount:300,status:"paid",paidByParticipantId:bb.id});
 hotel.splitRule={mode:"percent",shares:{[a.id]:50,[bb.id]:25,[c.id]:25}};
 const unpaid=createItem(b.event,{title:"لاحقًا",categoryKey:"food",plannedAmount:50,actualAmount:null,status:"planned"} as never);
 b.items=[food,hotel,unpaid];
 const r=finalReport(b);
 assert.equal(r.total,390);
 assert.deepEqual(r.categories.map(x=>x.key),["lodging","food"]);
 const by=Object.fromEntries(r.people.map(p=>[p.participantId,p]));
 assert.equal(by[a.id].cost,180);assert.equal(by[bb.id].cost,105);assert.equal(by[c.id].cost,105);
 assert.equal(by[a.id].byCategory.food,30);assert.equal(by[a.id].byCategory.lodging,150);
 // الصافي هو نفسه في شاشة القطة
 for(const bal of computeBalances(b))assert.equal(by[bal.participantId].net,bal.net);
 assert.equal(r.people.reduce((s,p)=>s+p.cost,0),r.total);
 const t=finalReportTable(r);
 assert.equal(t.head.length,2+3+1);assert.equal(t.rows.length,3);assert.equal(t.foot[t.foot.length-3],390);
});

test("البند غير الصالح يُحسب ضمن المتجاهَل ولا يغيّر المجموع",()=>{
 const b=createEventBundle(owner,{type:"trip",name:"t",baseCurrency:"SAR",participants:[{name:"B"}]} as never);
 const [a,bb]=b.participants;
 const bad=createItem(b.event,{title:"x",categoryKey:"food",plannedAmount:100,actualAmount:100,status:"paid",paidByParticipantId:a.id});
 bad.splitRule={mode:"amount",shares:{[a.id]:10,[bb.id]:10}};
 b.items=[bad];
 const r=finalReport(b);
 assert.equal(r.skipped,1);assert.equal(r.total,0);
});
