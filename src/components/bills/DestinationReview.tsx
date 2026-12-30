"use client";
import { ask } from "@/lib/dialog";
import {receiptLimit,receiptMarker,sameReceipt} from "@/lib/receiptReview";
import {useState} from "react";
import {useBackStep} from "@/lib/useBackStep";
import {formatMoney} from "@/lib/format";
import type {EventBundle} from "@/types/budget";
import type {Bill} from "@/lib/bills";
import {ReceiptImport} from "../import/ReceiptImport";
import {createItem,touch} from "@/lib/factory";
import {isMonthly,latestMonthKey,activeParticipants} from "@/lib/monthly";
export default function DestinationReview({bill,file,attach,group,save,close}:{bill:Bill;file?:Blob;personal?:boolean;/** حفظ أصل الفاتورة في المشروع */attach?:(eventId:string,marker:string)=>Promise<void>;group:EventBundle[];save:(b:EventBundle)=>Promise<void>;close:()=>void}){
 const [index,next]=useState(0),[payer,pick]=useState(""),[busy,lock]=useState(false),[error,warn]=useState(""),[added,setAdded]=useState(0),[keep,setKeep]=useState(true);
 useBackStep(()=>{if(!busy)close()});

 const b=group[index],event=b.event;
 const canKeep=!!file&&!!attach&&event.type==="project";
 const key=isMonthly(b)?latestMonthKey(b):undefined;
 const people=key?activeParticipants(b,key):b.participants;

 return <main className="mx-auto max-w-xl space-y-4 p-4 pb-28" dir="rtl">
 <h1 className="text-xl font-bold">{event.name} · {index+1} من {group.length}</h1>
 {added>0&&<p role="status" className="rounded-xl bg-surface p-3">أُضيف لكل الوجهات: {formatMoney(added,bill.currency)} · إجمالي الفاتورة: {formatMoney(Number(bill.amount)||0,bill.currency)}{added>Number(bill.amount)+0.0005&&<b className="block">المجموع صار أكبر من الفاتورة، فنفس المبلغ محسوب في أكثر من وجهة.</b>}</p>}
 <p>سيضاف المبلغ كاملًا أو البنود التي تختارها لهذه الوجهة فقط.{!canKeep&&<> <span>لا يُشارك المرفق.</span></>}</p>
 {canKeep&&<label className="flex items-start gap-2 rounded-xl bg-surface p-3"><input type="checkbox" disabled={busy} className="mt-1 accent-teal-700" checked={keep} onChange={e=>setKeep(e.target.checked)}/><span>احفظ أصل الفاتورة في المشروع<small className="block text-ink-500">يراه من يدير المشروع فقط، وتلقاه في قسم الفواتير.</small></span></label>}
 {group.length>1&&<button type="button" disabled={busy} className="rounded-xl border p-2" onClick={()=>{if(index+1===group.length)close();else{next(index+1);pick("");warn("");window.scrollTo(0,0)}}}>تخطّي هذه الوجهة</button>}
 <fieldset disabled={busy} key={event.id}>
 {people.length>0&&<label className="block rounded-xl bg-surface p-3">من دفع؟
 <select className="mt-2 block w-full rounded-xl border bg-surface p-3" value={payer} onChange={e=>{pick(e.target.value);warn("")}}>
 <option value="">اختر الدافع</option>{people.map(p=><option key={p.id} value={p.id}>{p.displayName}</option>)}</select></label>}
 <ReceiptImport incoming={bill} event={event} openBills={()=>{}} cancel={close} categories={b.categories.length?b.categories.map(c=>({key:c.key,label:c.name})):[{key:"supplies",label:"أخرى"}]} onAdd={async(rows,meta)=>{
 if(busy||!rows.length)return;
 if(people.length&&!people.some(p=>p.id===payer))return warn("اختر من دفع أولًا");
 lock(true);warn("");
 try{
 const marker=await receiptMarker(bill,event.id);
 const check=receiptLimit(b.items,marker,meta.currency,Number(bill.amount),rows.map(r=>r.amount));
 if(check.exceeds)return warn("أُضيف سابقًا "+check.prior+" والمتبقي "+check.remaining+" "+meta.currency+". اختر البنود المتبقية فقط أو عدّل المصروف السابق.");
 if(b.items.some(i=>sameReceipt(i.notes,marker))&&!(await ask("أضيفت هذه الفاتورة سابقًا. هل تريد إضافة بنود أخرى؟")))return;
 const items=rows.map(r=>createItem(event,{title:r.title,...(r.phaseId?{phaseId:r.phaseId}:{}),categoryKey:r.categoryKey,vendor:meta.vendor,currency:meta.currency,exchangeRate:meta.rate,plannedAmount:r.amount,actualAmount:r.amount,status:"paid",paidByParticipantId:payer||null,dueDate:meta.date,notes:marker,...(key?{monthKey:key}:{})}));
 await save(touch({...b,items:[...b.items,...items]}));
 if(canKeep&&keep)await attach!(event.id,marker);
 setAdded(v=>v+rows.reduce((sum,r)=>sum+r.amount,0));
 if(index+1===group.length)close();else{next(index+1);pick("");window.scrollTo(0,0)}
 }catch(e){warn(e instanceof Error?e.message:"تعذّر الحفظ في هذه الوجهة")}finally{lock(false)}
 }}/>
 </fieldset>
 <p role="status">{busy?"جارٍ الحفظ…":error}</p>
 {index>0&&<small>تظل الوجهات السابقة محفوظة عند الإلغاء.</small>}
 </main>
}
