import test from "node:test";
import assert from "node:assert/strict";
import {createEventBundle,createItem} from "../src/lib/factory.ts";
import {
 computeBalances,computeTransfers,currencyDecimals,invalidSettlementItems,itemSplitIssue,
 money,participantLinks,participantSummary,removeParticipantSafely,toBase,
} from "../src/lib/accounting.ts";
import type {EventBundle} from "../src/types/budget.ts";

const owner={id:"o",displayName:"Owner",phoneNormalized:"",createdAt:""};
function trio(currency="SAR"):EventBundle{
 const b=createEventBundle(owner,{type:"trip",name:"t",baseCurrency:currency,participants:[{name:"B"},{name:"C"}]} as never);
 assert.equal(b.participants.length,3);
 return b;
}
const net=(b:EventBundle)=>Object.fromEntries(computeBalances(b).map(x=>[x.displayName,x.net]));
const sumNet=(b:EventBundle)=>computeBalances(b).reduce((a,x)=>a+money(b.event.baseCurrency).toCents(x.net),0);

test("custom amounts split exactly and sum to zero",()=>{
 const b=trio();const [a,bb,c]=b.participants;
 const i=createItem(b.event,{title:"dinner",categoryKey:"food",plannedAmount:100,actualAmount:100,status:"paid",paidByParticipantId:a.id});
 i.splitRule={mode:"amount",shares:{[a.id]:20,[bb.id]:30,[c.id]:50}};
 b.items=[i];
 assert.equal(itemSplitIssue(i,b.participants),null);
 const n=net(b);
 assert.equal(n[a.displayName],80);assert.equal(n.B,-30);assert.equal(n.C,-50);
 assert.equal(sumNet(b),0);
});

test("custom amounts that do not add up block settlement instead of guessing",()=>{
 const b=trio();const [a,bb]=b.participants;
 const i=createItem(b.event,{title:"x",categoryKey:"food",plannedAmount:100,actualAmount:100,status:"paid",paidByParticipantId:a.id});
 i.splitRule={mode:"amount",shares:{[a.id]:20,[bb.id]:30}};
 b.items=[i];
 assert.match(itemSplitIssue(i,b.participants)!,/مجموع المبالغ/);
 assert.equal(invalidSettlementItems(b).length,1);
 assert.deepEqual(computeTransfers(b),[]);
 assert.equal(net(b).B,0);
});

test("percent split must total 100 and rounds without losing units",()=>{
 const b=trio();const [a,bb,c]=b.participants;
 const i=createItem(b.event,{title:"x",categoryKey:"food",plannedAmount:100,actualAmount:100,status:"paid",paidByParticipantId:a.id});
 i.splitRule={mode:"percent",shares:{[a.id]:33.33,[bb.id]:33.33,[c.id]:33.34}};
 b.items=[i];
 assert.equal(itemSplitIssue(i,b.participants),null);
 assert.equal(sumNet(b),0);
 i.splitRule={mode:"percent",shares:{[a.id]:50,[bb.id]:40}};
 assert.match(itemSplitIssue(i,b.participants)!,/100%/);
});

test("two payers are credited in proportion and totals stay exact",()=>{
 const b=trio();const [a,bb,c]=b.participants;
 const i=createItem(b.event,{title:"hotel",categoryKey:"lodging",plannedAmount:300,actualAmount:300,status:"paid",paidByParticipantId:a.id});
 i.payers=[{participantId:a.id,amount:200},{participantId:bb.id,amount:100}];
 b.items=[i];
 const n=net(b);
 assert.equal(n[a.displayName],100);assert.equal(n.B,0);assert.equal(n.C,-100);
 const t=computeTransfers(b);
 assert.equal(t.length,1);assert.equal(t[0].fromParticipantId,c.id);assert.equal(t[0].toParticipantId,a.id);assert.equal(t[0].amount,100);
 i.payers=[{participantId:a.id,amount:200},{participantId:bb.id,amount:50}];
 assert.match(itemSplitIssue(i,b.participants)!,/الدافعون/);
 assert.deepEqual(computeTransfers(b),[]);
});

test("payers in a foreign currency convert once and sum to the base total",()=>{
 const b=trio();const [a,bb]=b.participants;
 const i=createItem(b.event,{title:"museum",categoryKey:"activities",currency:"EUR",exchangeRate:4.0567,plannedAmount:33.33,actualAmount:33.33,status:"paid",paidByParticipantId:a.id});
 i.payers=[{participantId:a.id,amount:11.11},{participantId:bb.id,amount:22.22}];
 b.items=[i];
 const paid=computeBalances(b).reduce((s,x)=>s+money("SAR").toCents(x.paid),0);
 assert.equal(paid,money("SAR").toCents(toBase(33.33,4.0567,"SAR")));
 assert.equal(sumNet(b),0);
});

test("participant summary uses the custom split",()=>{
 const b=trio();const [a,bb,c]=b.participants;
 const i=createItem(b.event,{title:"x",categoryKey:"food",plannedAmount:90,actualAmount:90,status:"paid",paidByParticipantId:a.id});
 i.splitRule={mode:"amount",shares:{[a.id]:10,[bb.id]:20,[c.id]:60}};
 b.items=[i];
 const s=participantSummary(b,c.id)!;
 assert.equal(s.actualShare,60);assert.equal(s.net,-60);
});

test("removing a participant with money keeps everyone else's balance",()=>{
 const b=trio();const [a,bb,c]=b.participants;
 const i1=createItem(b.event,{title:"x",categoryKey:"food",plannedAmount:90,actualAmount:90,status:"paid",paidByParticipantId:a.id});
 const i2=createItem(b.event,{title:"y",categoryKey:"food",plannedAmount:30,actualAmount:30,status:"paid",paidByParticipantId:c.id});
 b.items=[i1,i2];
 const before=net(b);
 assert.equal(participantLinks(b,c.id).linked,true);
 const r=removeParticipantSafely(b,c.id);
 assert.equal(r.mode,"retired");
 assert.deepEqual(net(r.bundle),before);
 assert.equal(r.bundle.participants.find(p=>p.id===c.id)!.weight,0);
 // بند جديد بعد الإخراج لا يحمّله شيئاً
 const i3=createItem(r.bundle.event,{title:"z",categoryKey:"food",plannedAmount:20,actualAmount:20,status:"paid",paidByParticipantId:a.id});
 r.bundle.items.push(i3);
 assert.equal(net(r.bundle).C,before.C);
 assert.equal(invalidSettlementItems(r.bundle).length,0);
});

test("removing an unlinked participant deletes them",()=>{
 const b=trio();const [a,,c]=b.participants;
 const i=createItem(b.event,{title:"plan",categoryKey:"food",plannedAmount:90,status:"planned"});
 i.excludedParticipantIds=[c.id];
 b.items=[i];void a;
 const r=removeParticipantSafely(b,c.id);
 assert.equal(r.mode,"deleted");
 assert.equal(r.bundle.participants.length,2);
 assert.deepEqual(r.bundle.items[0].excludedParticipantIds,[]);
});

test("ISO minor units for zero, two and three decimal currencies",()=>{
 assert.equal(currencyDecimals("JPY"),0);
 assert.equal(currencyDecimals("KRW"),0);
 assert.equal(currencyDecimals("SAR"),2);
 assert.equal(currencyDecimals("EUR"),2);
 assert.equal(currencyDecimals("KWD"),3);
 assert.equal(currencyDecimals("JOD"),3);
 assert.equal(currencyDecimals("TND"),3);
 assert.equal(currencyDecimals("ZZZ"),2);
 assert.equal(money("KRW").round2(1000.6),1001);
 assert.equal(money("OMR").round2(1.2345),1.235);
});

test("KRW event splits whole won only",()=>{
 const b=trio("KRW");const [a]=b.participants;
 const i=createItem(b.event,{title:"x",categoryKey:"food",currency:"KRW",exchangeRate:1,plannedAmount:10000,actualAmount:10000,status:"paid",paidByParticipantId:a.id});
 b.items=[i];
 for(const x of computeBalances(b))assert.equal(Number.isInteger(x.net),true);
 assert.equal(sumNet(b),0);
});

test("monthly removal is refused while the person has money this month",async()=>{
 const {moneyFromMonth}=await import("../src/lib/monthly.ts");
 const b=createEventBundle(owner,{type:"monthly",name:"m",participants:[{name:"B"}]} as never);
 const [a,bb]=b.participants;
 const key=b.event.months![0].key;
 const i=createItem(b.event,{title:"rent",categoryKey:b.categories[0].key,plannedAmount:100,actualAmount:100,status:"paid",paidByParticipantId:bb.id,monthKey:key});
 b.items=[i];
 assert.equal(moneyFromMonth(b,bb.id,key),1);
 assert.equal(moneyFromMonth(b,a.id,key),0);
});

test("a refund (negative amount) is credited to its payer so balances still sum to zero",()=>{
 const b=trio();const [a]=b.participants;
 const spend=createItem(b.event,{title:"hotel",categoryKey:"lodging",actualAmount:100,status:"paid",paidByParticipantId:a.id});
 const refund=createItem(b.event,{title:"refund",categoryKey:"lodging",actualAmount:-10,status:"paid",paidByParticipantId:a.id});
 b.items=[spend,refund];
 assert.equal(sumNet(b),0);
 assert.equal(computeBalances(b)[0].paid,90);
});

test("a refund keeps custom shares and several receivers valid (they hold magnitudes)",()=>{
 const b=trio();const [a,c]=b.participants;
 const refund=createItem(b.event,{title:"refund",categoryKey:"lodging",actualAmount:-30,status:"paid",paidByParticipantId:a.id});
 refund.payers=[{participantId:a.id,amount:20},{participantId:c.id,amount:10}];
 refund.splitRule={mode:"amount",shares:{[a.id]:15,[c.id]:15}};
 assert.equal(itemSplitIssue(refund,b.participants),null);
 b.items=[refund];
 assert.equal(sumNet(b),0);
 assert.deepEqual(computeBalances(b).slice(0,2).map(x=>[x.paid,x.owed]),[[-20,-15],[-10,-15]]);
 refund.payers[1].amount=5;
 assert.notEqual(itemSplitIssue(refund,b.participants),null);
});
