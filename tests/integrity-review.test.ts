import test from "node:test";
import assert from "node:assert/strict";
import {createEventBundle,createItem} from "../src/lib/factory.ts";
import {newTask} from "../src/lib/project.ts";
import {contractProgress} from "../src/lib/contract.ts";
import {money,participantSummary,suggestAllocations,computeItemSplits,computeTransfers} from "../src/lib/accounting.ts";
import {normalizeReceipt,totalGap} from "../src/lib/receipt.ts";
import {parseBill} from "../src/lib/billParse.ts";
import {parseAmountInput} from "../src/lib/format.ts";
import {extractCurrency} from "../src/lib/parseExpense.ts";
const bundle=()=>createEventBundle({id:"p",displayName:"Owner",phoneNormalized:"",createdAt:""},{type:"trip",name:"Test",participants:[{name:"B"},{name:"C"}]});
test("Contract excludes unrelated payments and distinguishes unknown progress",()=>{
 const b=bundle();
 b.event.type="project";
 b.event.phases=[{id:"p",title:"Roof",status:"active"}];
 const c={id:"c",title:"Tiles",amount:50,phase:"p"};
 const i={...createItem(b.event,{title:"part",categoryKey:"supplies",plannedAmount:50,actualAmount:60}),contractId:"c",phaseId:"p"};
 b.items=[i,{...i,id:"other",contractId:"x"}];
 assert.equal(contractProgress(b,c)[0].progress,null);
 b.tasks=[newTask(b.event.id,{phaseId:"p",title:"a",status:"done"}),newTask(b.event.id,{phaseId:"p",title:"b"})];
 assert.deepEqual(contractProgress(b,c)[0],{phase:b.event.phases[0],planned:50,paid:60,progress:50,paidPercent:120,over:true});
});
for(const currency of ["JPY","SAR","KWD"])test("Allocation and contingency preserve minor units "+currency,()=>{
 const {sum,fromCents}=money(currency);
 const total=fromCents(1001);
 assert.equal(sum(Object.values(suggestAllocations(total,undefined,currency))),total);
 const b=bundle();
 Object.assign(b.event,{baseCurrency:currency,contingencyPercent:10});
 b.items=[createItem(b.event,{categoryKey:"food",title:"meal",plannedAmount:fromCents(10),currency,exchangeRate:1})];
 assert.equal(sum(b.participants.map(p=>participantSummary(b,p.id)!.plannedShare)),fromCents(11));
});
test("No silent fallback or partial transfers",()=>{
 const b=bundle();
 const i=createItem(b.event,{categoryKey:"food",title:"meal",plannedAmount:60,actualAmount:60,paidByParticipantId:b.participants[0].id});
 b.items=[i,{...i,id:"excluded",excludedParticipantIds:b.participants.map(p=>p.id)}];
 assert.ok(computeItemSplits(b.items[1],b.participants).every(s=>!s.included));
 assert.deepEqual(computeTransfers(b),[]);
 b.items[1]={...i,id:"missing",paidByParticipantId:"unknown"};
 assert.deepEqual(computeTransfers(b),[]);
});
test("Receipts retain fils and round yen",()=>{
 assert.equal(totalGap([{amount:1.234}],1.237,"KWD"),0.003);
 assert.equal(normalizeReceipt({currency:"kwd",total:1.2345}).total,1.235);
 assert.equal(normalizeReceipt({currency:"JPY",total:123.5}).total,124);
});
test("Arabic yen and merchant title",()=>{
 assert.equal(extractCurrency("٥٠٠ ين"),"JPY");
 assert.equal(extractCurrency("خمسين"),null);
 assert.equal(parseBill("Demo Store Kuwait\nTotal: 3 KWD").vendor,"Demo Store Kuwait");
 assert.equal(parseAmountInput("12,345"),null);
 assert.equal(parseAmountInput("١٢٬٣٤٥"),12345);
});

import {duplicateGroups} from "../src/lib/bills.ts";
test("Cross-device duplicate review preserves both records and ignores weak matches",()=>{
 const b={id:"a",vendor:"متجر",amount:"1.200",ref:"١٢",receipt:"",currency:"KWD",date:"2026-12-15",folder:"",notes:"",products:[],filename:"",updated:1};
 const copy={...b,id:"b",ref:"12",amount:"1.2"};
 assert.deepEqual(duplicateGroups([b,copy,{...copy,id:"c",currency:"SAR"}]),[[b,copy]]);
 assert.deepEqual(duplicateGroups([{...b,ref:""},{...copy,ref:""}]),[]);
});

test("Unreadable PDF glyph IDs cannot become a seller or a total",()=>{
 const r=parseBill("D\\u0000e\\u0000mo Store Kuwait\nTotal: 400\\u0000\nTotal: 10 SAR".replaceAll("\\u0000",String.fromCharCode(0)));
 assert.notEqual(r.vendor,"Demo Store Kuwait");
 assert.equal(r.amount,10);
});
