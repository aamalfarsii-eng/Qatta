"use client";
import {useState} from "react";
import type {EventBundle} from "@/types/budget";
import type {Bill} from "@/lib/bills";
import {ReceiptImport} from "../import/ReceiptImport";
import {createItem,touch} from "@/lib/factory";
import {isMonthly,latestMonthKey,activeParticipants} from "@/lib/monthly";
export default function DestinationReview({bill,group,save,close}:{bill:Bill;group:EventBundle[];save:(b:EventBundle)=>Promise<void>;close:()=>void}){
 const [index,next]=useState(0),[payer,pick]=useState(""),[busy,lock]=useState(false),[error,warn]=useState("");
 const [phase,selectPhase]=useState("");
 const b=group[index],event=b.event;
 const key=isMonthly(b)?latestMonthKey(b):undefined;
 const people=key?activeParticipants(b,key):b.participants;
 const marker="فاتورة · "+bill.id;
 return <main className="mx-auto max-w-xl space-y-4 p-4 pb-28" dir="rtl">
 <h1 className="text-xl font-bold">{event.name} · {index+1} من {group.length}</h1>
 <p>سيضاف المبلغ كاملًا أو البنود التي تختارها لهذه الوجهة فقط. لا يُشارك المرفق.</p>
 <fieldset disabled={busy} key={event.id}>
 {people.length>0&&<label className="block rounded-xl bg-surface p-3">من دفع؟
 <select className="mt-2 block w-full rounded-xl border bg-surface p-3" value={payer} onChange={e=>{pick(e.target.value);warn("")}}>
 <option value="">اختر الدافع</option>{people.map(p=><option key={p.id} value={p.id}>{p.displayName}</option>)}</select></label>}
 {event.type==="project"&&!!event.phases?.length&&<label className="block rounded-xl bg-surface p-3">مرحلة المصروف
 <select className="block w-full border bg-surface p-3" value={phase} onChange={e=>selectPhase(e.target.value)}><option value="">مصروف عام بلا مرحلة</option>{event.phases.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>}
 <ReceiptImport incoming={bill} event={event} openBills={()=>{}} cancel={close} categories={b.categories.length?b.categories.map(c=>({key:c.key,label:c.name})):[{key:"supplies",label:"أخرى"}]} onAdd={async(rows,meta)=>{
 if(busy||!rows.length)return;
 if(people.length&&!people.some(p=>p.id===payer))return warn("اختر من دفع أولًا");
 if(b.items.some(i=>i.notes===marker)&&!confirm("أضيفت هذه الفاتورة سابقًا. هل تريد إضافة بنود أخرى؟"))return;
 lock(true);warn("");
 try{
 const items=rows.map(r=>createItem(event,{title:r.title,...(phase?{phaseId:phase}:{}),categoryKey:r.categoryKey,vendor:meta.vendor,currency:meta.currency,exchangeRate:meta.rate,plannedAmount:r.amount,actualAmount:r.amount,status:"paid",paidByParticipantId:payer||null,dueDate:meta.date,notes:marker,...(key?{monthKey:key}:{})}));
 await save(touch({...b,items:[...b.items,...items]}));
 if(index+1===group.length)close();else{next(index+1);pick("");selectPhase("");window.scrollTo(0,0)}
 }catch(e){warn(e instanceof Error?e.message:"تعذّر الحفظ في هذه الوجهة")}finally{lock(false)}
 }}/>
 </fieldset>
 <p role="status">{busy?"جارٍ الحفظ…":error}</p>
 {index>0&&<small>تظل الوجهات السابقة محفوظة عند الإلغاء.</small>}
 </main>
}
