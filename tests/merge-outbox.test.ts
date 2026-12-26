import test from "node:test";
import assert from "node:assert/strict";
import {createEventBundle,createItem,createParticipant} from "../src/lib/factory.ts";
import {mergeBundles,rowPatch,bundleChanged as bc} from "../src/lib/merge.ts";
const awaitImport={bundleChanged:bc};
import {enqueue,dequeue,parseOutbox,isNetworkError} from "../src/lib/outbox.ts";
import type {EventBundle} from "../src/types/budget.ts";

const owner={id:"o",displayName:"Owner",phoneNormalized:"",createdAt:""};
const clone=(b:EventBundle):EventBundle=>JSON.parse(JSON.stringify(b));
function base(){
 const b=createEventBundle(owner,{type:"trip",name:"t",baseCurrency:"SAR",participants:[{name:"B"}]} as never);
 const [a]=b.participants;
 b.items=[createItem(b.event,{title:"عشاء",categoryKey:"food",plannedAmount:100,actualAmount:100,status:"paid",paidByParticipantId:a.id}),
          createItem(b.event,{title:"فندق",categoryKey:"lodging",plannedAmount:300,actualAmount:null,status:"planned"} as never)];
 b.items[0].updatedAt="2026-12-17T08:00:00.000Z";b.items[1].updatedAt="2026-12-17T08:00:00.000Z";
 return b;
}

test("إضافة عندي وإضافة عندهم تبقيان معًا",()=>{
 const b=base();const mine=clone(b),theirs=clone(b);
 mine.items.push(createItem(b.event,{title:"قهوة",categoryKey:"food",plannedAmount:20,actualAmount:null,status:"planned"} as never));
 theirs.items.push(createItem(b.event,{title:"تذاكر",categoryKey:"activities",plannedAmount:50,actualAmount:null,status:"planned"} as never));
 const {bundle,conflicts}=mergeBundles(b,mine,theirs);
 assert.deepEqual(bundle.items.map(i=>i.title).sort(),["تذاكر","عشاء","فندق","قهوة"].sort());
 assert.equal(conflicts.length,0);
});

test("تعديل عند طرف واحد يُعتمد، وحذف عندي لبند لم يتغير عندهم يُحذف",()=>{
 const b=base();const mine=clone(b),theirs=clone(b);
 mine.items=mine.items.filter(i=>i.title!=="فندق");
 theirs.items[0]={...theirs.items[0],plannedAmount:120,updatedAt:"2026-12-17T09:00:00.000Z"};
 const {bundle}=mergeBundles(b,mine,theirs);
 assert.deepEqual(bundle.items.map(i=>i.title),["عشاء"]);
 assert.equal(bundle.items[0].plannedAmount,120);
});

test("حذفته أنا وعدّلوه هم: يبقى تعديلهم. تعارض على نفس البند: الأحدث ويُسجّل",()=>{
 const b=base();const mine=clone(b),theirs=clone(b);
 mine.items=mine.items.filter(i=>i.title!=="فندق");
 theirs.items[1]={...theirs.items[1],plannedAmount:350,updatedAt:"2026-12-17T09:00:00.000Z"};
 mine.items[0]={...mine.items[0],title:"عشاء البحر",updatedAt:"2026-12-17T10:00:00.000Z"};
 theirs.items[0]={...theirs.items[0],title:"عشاء الجبل",updatedAt:"2026-12-17T09:30:00.000Z"};
 const {bundle,conflicts}=mergeBundles(b,mine,theirs);
 assert.equal(bundle.items.find(i=>i.id===b.items[1].id)?.plannedAmount,350);
 assert.equal(bundle.items.find(i=>i.id===b.items[0].id)?.title,"عشاء البحر");
 assert.deepEqual(conflicts.map(c=>c.kind),["item"]);
});

test("مشارك حذفوه وما زال دافعًا في بند عندي يعود",()=>{
 const b=base();const p=createParticipant(b.event.id,{displayName:"C"} as never);b.participants.push(p);
 const mine=clone(b),theirs=clone(b);
 theirs.participants=theirs.participants.filter(x=>x.id!==p.id);
 mine.items.push(createItem(b.event,{title:"وقود",categoryKey:"transport",plannedAmount:80,actualAmount:80,status:"paid",paidByParticipantId:p.id}));
 const {bundle}=mergeBundles(b,mine,theirs);
 assert.ok(bundle.participants.some(x=>x.id===p.id));
});

test("حقول الحدث: اسم تغيّر عندي وعملة/تاريخ عندهم يجتمعان",()=>{
 const b=base();const mine=clone(b),theirs=clone(b);
 mine.event.name="رحلة جديدة";theirs.event.endDate="2026-12-30";
 const {bundle}=mergeBundles(b,mine,theirs);
 assert.equal(bundle.event.name,"رحلة جديدة");assert.equal(bundle.event.endDate,"2026-12-30");
});

test("صندوق الإرسال: الأساس الأول يبقى، والتحليل يرفض التالف",()=>{
 const b=base();const m1=clone(b);m1.event.name="1";const m2=clone(b);m2.event.name="2";
 let box=enqueue({},m1,b);box=enqueue(box,m2,m1);
 assert.equal(box[b.event.id].mine.event.name,"2");
 assert.equal(box[b.event.id].base?.event.name,b.event.name);
 assert.deepEqual(parseOutbox(JSON.stringify(box))[b.event.id].mine.event.name,"2");
 assert.deepEqual(parseOutbox("{bad"),{});
 assert.deepEqual(parseOutbox(JSON.stringify({x:{mine:{event:{id:"y"}}}})),{});
 assert.deepEqual(dequeue(box,b.event.id),{});
 assert.ok(isNetworkError(new Error("تعذّر حفظ البنود: TypeError: Failed to fetch")));
 assert.ok(isNetworkError(new Error("أي شيء"),false));
 assert.ok(!isNetworkError(new Error("new row violates row-level security policy")));
});

test("اختلاف الشكل فقط (ترتيب المفاتيح، null مقابل غياب) لا يُعد تعديلًا فلا يعيد بندًا حذفته",()=>{
 const b=base();const mine=clone(b);
 const theirs=clone(b);
 theirs.items=theirs.items.map(i=>{const r:Record<string,unknown>={};for(const k of Object.keys(i).reverse())r[k]=(i as never)[k];r.extraNull=null;return r as never;});
 mine.items=mine.items.filter(i=>i.title!=="فندق");
 const {bundle,conflicts}=mergeBundles(b,mine,theirs);
 assert.deepEqual(bundle.items.map(i=>i.title),["عشاء"]);
 assert.equal(conflicts.length,0);
});

test("bundleChanged: نفس المحتوى بشكل مختلف = لم يتغير",()=>{
 const b=base();const same=clone(b);(same.items[0] as never as Record<string,unknown>).x=null;
 const {bundleChanged}=awaitImport;
 assert.equal(bundleChanged(b,same),false);
 const other=clone(b);other.items[0].title="غير";
 assert.equal(bundleChanged(b,other),true);
});

test("نسخة الخادم بعد الحفظ (updatedAt من الخادم، صيغة +00:00، ترتيب المستبعدين) تُعد بلا تغيير",()=>{
 const b=base();const [a,bb]=b.participants;b.items[0].excludedParticipantIds=[a.id,bb.id];
 const server=clone(b);
 server.items=server.items.map(i=>({...i,updatedAt:"2026-12-17T11:11:11.123456+00:00",excludedParticipantIds:[...i.excludedParticipantIds].reverse()}));
 server.event.updatedAt="2026-12-17T11:11:11+00:00";
 assert.equal(awaitImport.bundleChanged(b,server),false);
 // وحذف بند عندي يبقى محذوفًا رغم اختلاف الشكل
 const mine=clone(b);mine.items=mine.items.slice(0,1);
 assert.equal(mergeBundles(b,mine,server).bundle.items.length,1);
});

test("نفس البند: اسم عدّلته أنا ومبلغ عدّله غيري يجتمعان بلا تعارض، والمبالغ لا تُخلط من نسختين",()=>{
 const b=base();const mine=clone(b),theirs=clone(b);
 mine.items[0]={...mine.items[0],title:"عشاء البحر",updatedAt:"2026-12-17T10:00:00.000Z"};
 theirs.items[0]={...theirs.items[0],actualAmount:150,updatedAt:"2026-12-17T09:00:00.000Z"};
 let r=mergeBundles(b,mine,theirs);
 assert.equal(r.bundle.items[0].title,"عشاء البحر");assert.equal(r.bundle.items[0].actualAmount,150);assert.equal(r.conflicts.length,0);
 mine.items[0]={...mine.items[0],plannedAmount:200,actualAmount:200};
 r=mergeBundles(b,mine,theirs);
 assert.equal(r.bundle.items[0].actualAmount,200);assert.equal(r.bundle.items[0].plannedAmount,200);assert.equal(r.conflicts.length,1);
});

test("الحفظ يرسل الأعمدة المتغيرة فقط، والمبالغ كتلة واحدة",()=>{
 const prev={id:"1",event_id:"e",title:"أ",notes:null,planned_amount:10,actual_amount:10,status:"paid"};
 assert.deepEqual(rowPatch(prev,{...prev,title:"ب"}),{title:"ب"});
 assert.deepEqual(rowPatch(prev,{...prev,actual_amount:12}),{planned_amount:10,actual_amount:12,status:"paid"});
 assert.deepEqual(rowPatch(prev,{...prev}),{});
});

test("نفس التحويل سجّله الطرفان يُحسب مرة، وتحويلان متساويان من جهاز واحد يبقيان",()=>{
 const b=base();const [a,c]=b.participants;const st=(id:string,note?:string)=>({id,eventId:b.event.id,fromParticipantId:c.id,toParticipantId:a.id,amount:50,completedAt:"2026-12-17T10:00:00.000Z",...(note?{note}:{})});
 const mine=clone(b),theirs=clone(b);
 mine.settlements=[st("m1","رقم 7")];theirs.settlements=[st("t1")];
 let r=mergeBundles(b,mine,theirs).bundle.settlements;
 assert.deepEqual(r.map(x=>x.id),["t1"]);assert.equal(r[0].note,"رقم 7");
 mine.settlements=[st("m1"),st("m2")];
 r=mergeBundles(b,mine,theirs).bundle.settlements;
 assert.equal(r.length,2);
 theirs.settlements=[];
 assert.equal(mergeBundles(b,mine,theirs).bundle.settlements.length,2);
});
