// تقسيم المصاريف والتسويات وتقليل التحويلات، ببيانات وهمية
import test from "node:test";
import assert from "node:assert/strict";
import {computeBalances,computeTransfers,simplifyDebts,splitCentsByWeight,computeItemSplits,participantSummary} from "../../../src/lib/accounting.ts";
import {person,item,bundle,rng} from "./helpers.ts";

const scale=(c:string)=>c==="JPY"?1:c==="KWD"?1000:100;
const units=(v:number,c:string)=>Math.round(v*scale(c));

test("SPL-01 مجموع الحصص يساوي المبلغ بالضبط بالريال والدينار والين", ()=>{
  const ps=[person("a"),person("b",2),person("c",3)];
  for(const [cur,amt] of [["SAR",100],["KWD",10],["JPY",1001]] as const){
    const s=computeItemSplits(item({actualAmount:amt,currency:cur,paidByParticipantId:"a"}),ps,"actual",cur);
    const total=s.reduce((n,x)=>n+units(x.amountBase,cur),0);
    assert.equal(total,units(amt,cur),cur);
    for(const x of s)assert.equal(Number.isInteger(units(x.amountBase,cur)*1),true);
    if(cur==="JPY")assert.ok(s.every(x=>Number.isInteger(x.amountBase)),"حصص الين بلا كسور");
  }
});

test("SPL-02 مجموع الأرصدة صفر، والتحويلات تصفّي الكل (اختبار عشوائي 300 حالة)", ()=>{
  const r=rng(7);
  for(let k=0;k<300;k++){
    const cur=["SAR","KWD","JPY"][k%3];
    const ps=Array.from({length:2+Math.floor(r()*9)},(_,i)=>person("p"+i,1+Math.floor(r()*3)));
    const items=Array.from({length:1+Math.floor(r()*12)},()=>{
      const foreign=r()<.4;
      return item({currency:foreign?"USD":cur,exchangeRate:foreign?[3.75,0.307,150.2][k%3]:1,actualAmount:Math.round(r()*50000)/100,
        paidByParticipantId:ps[Math.floor(r()*ps.length)].id,excludedParticipantIds:r()<.3?[ps[Math.floor(r()*ps.length)].id]:[]});
    });
    const b=bundle(cur,ps,items);
    const bal=computeBalances(b);
    assert.equal(bal.reduce((n,x)=>n+units(x.net,cur),0),0,"مجموع الأرصدة "+cur+" حالة "+k);
    const t=computeTransfers(b);
    const after=new Map(bal.map(x=>[x.participantId,units(x.net,cur)]));
    for(const x of t){after.set(x.fromParticipantId,after.get(x.fromParticipantId)!+units(x.amount,cur));after.set(x.toParticipantId,after.get(x.toParticipantId)!-units(x.amount,cur))}
    assert.ok([...after.values()].every(v=>v===0),"بقي رصيد بعد التحويلات، حالة "+k);
    const nonzero=bal.filter(x=>units(x.net,cur)!==0).length;
    assert.ok(t.length<=Math.max(0,nonzero-1),"عدد التحويلات "+t.length+" > "+(nonzero-1));
    assert.ok(t.every(x=>x.amount>0),"تحويل بصفر أو سالب");
  }
});

test("SPL-03 التسوية المسجلة تُغلق الدين", ()=>{
  const ps=[person("a"),person("b")];
  const b=bundle("KWD",ps,[item({currency:"KWD",actualAmount:10.001,paidByParticipantId:"a"})]);
  const before=computeTransfers(b);
  assert.deepEqual(before.map(t=>[t.fromParticipantId,t.toParticipantId,t.amount]),[["b","a",5]]);
  b.settlements=[{id:"s1",eventId:"ev-test",fromParticipantId:"b",toParticipantId:"a",amount:5,completedAt:"2026-01-02"}];
  assert.equal(computeTransfers(b).length,0);
});

test("SPL-04 الدفع بعملة أجنبية يُحوّل لعملة الحدث قبل القسمة", ()=>{
  const ps=[person("a"),person("b")];
  const b=bundle("SAR",ps,[item({currency:"JPY",exchangeRate:0.02508,actualAmount:15000,paidByParticipantId:"a"})]);
  const bal=computeBalances(b);
  assert.equal(bal[0].paid,376.2);
  assert.equal(bal[1].net,-188.1);
});

test("SPL-05 [BUG-SPL-01] استبعاد كل المشاركين يقسم البند على الجميع بصمت",{todo:"BUG-SPL-01"},()=>{
  const ps=[person("a"),person("b")];
  const s=computeItemSplits(item({actualAmount:100,paidByParticipantId:"a",excludedParticipantIds:["a","b"]}),ps);
  // المتوقع: لا تقسيم أو تنبيه؛ الفعلي: كل واحد 50
  assert.ok(s.every(x=>!x.included),"الحصص: "+s.map(x=>x.amountBase).join(","));
});

test("SPL-06 [BUG-SPL-02] بند دافعه غير موجود في المشاركين يختفي من الحساب كاملًا",{todo:"BUG-SPL-02"},()=>{
  const ps=[person("a"),person("b")];
  const b=bundle("SAR",ps,[item({actualAmount:100,paidByParticipantId:"deleted-person"})]);
  const owed=computeBalances(b).reduce((n,x)=>n+x.owed,0);
  // المتوقع: يظهر تنبيه أو تُحسب الحصص؛ الفعلي: 0 ولا تنبيه
  assert.equal(owed,100);
});

test("SPL-07 [BUG-SPL-03] حصة الاحتياطي في ملخص المشارك تُحسب بكسور ثم تُقرّب وحدها",{todo:"BUG-SPL-03"},()=>{
  const ps=[person("a"),person("b"),person("c")];
  const b=bundle("SAR",ps,[item({actualAmount:null,plannedAmount:100})]);
  b.event.contingencyPercent=10; // 10 ريال احتياطي ÷ 3
  const shares=ps.map(p=>participantSummary(b,p.id)!.plannedShare);
  const sum=Math.round(shares.reduce((a,b)=>a+b,0)*100);
  assert.equal(sum,11000,"مجموع الحصص المخططة "+shares.join(" + "));
});

test("SPL-08 الوزن صفر يعني لا حصة", ()=>{
  const m=splitCentsByWeight(1000,[{id:"a",weight:0},{id:"b",weight:1}]);
  assert.equal(m.get("a"),0);assert.equal(m.get("b"),1000);
});

test("SPL-09 مبالغ سالبة (استرجاع) تُقسم بالسالب ويبقى المجموع صفرًا", ()=>{
  const ps=[person("a"),person("b"),person("c")];
  const b=bundle("SAR",ps,[item({actualAmount:100,paidByParticipantId:"a"}),item({actualAmount:-10,paidByParticipantId:"a"})]);
  const bal=computeBalances(b);
  assert.equal(bal.reduce((n,x)=>n+units(x.net,"SAR"),0),0);
  assert.equal(bal[0].paid,90);
});

test("SPL-10 الأداء: تقليل التحويلات لـ 12 صاحب رصيد", ()=>{
  const bal=Array.from({length:12},(_,i)=>({participantId:"p"+i,net:i<11?-(i+1):66}));
  const t0=performance.now();simplifyDebts(bal);const ms=performance.now()-t0;
  assert.ok(ms<500,"استغرق "+ms.toFixed(0)+" ملّي ثانية");
});
