import {useState} from "react";
import type {TravelPlan,PlanItem} from "@/lib/travelPlan";
import {Button,AmountInput,TextInput} from "../ui";
export function PlanEditor({plan,save,cancel,busy}:{plan:TravelPlan;save:(p:TravelPlan)=>void;cancel:()=>void;busy:boolean}){
 const [draft,set]=useState(()=>structuredClone(plan));
 const refresh=()=>set({...draft});
 function group(list:PlanItem[]){
 return <div className="space-y-2">{list.map((x,i)=><div key={x.id} className="rounded-xl bg-sand-50 p-3">
 <label>البند<TextInput value={x.title} onChange={e=>{x.title=e.target.value;refresh()}}/></label>
 <label>التكلفة · {plan.currency}<AmountInput value={x.amount} precision={3} onCommit={n=>{if((n??0)!==x.amount)delete x.priceKind;x.amount=n??0;refresh()}}/></label>
 <label>ملاحظة<TextInput value={x.note||""} onChange={e=>{x.note=e.target.value;refresh()}}/></label>
 <button type="button" className="mt-2 text-over-600" onClick={()=>{list.splice(i,1);refresh()}}>إزالة من الخطة</button></div>)}
 <Button variant="secondary" onClick={()=>{list.push({id:crypto.randomUUID(),amount:0,title:"",note:null,categoryKey:"activities",place:null,sourceName:null,sourceUrl:null});refresh()}}>+ بند جديد</Button></div>
 }
 return <fieldset disabled={busy} className="space-y-4">
 <label>ملخص الخطة<textarea className="block w-full rounded-lg border p-2" value={draft.summary} onChange={e=>set({...draft,summary:e.target.value})}/></label>
 <b>الحجوزات</b>{group(draft.fixed)}
 {draft.days.map(d=><details key={d.day}><summary className="py-3">اليوم {d.day} · {d.title}</summary>
 <label>عنوان اليوم<TextInput value={d.title} onChange={e=>{d.title=e.target.value;refresh()}}/></label>
 <label>التاريخ<TextInput type="date" value={d.date||""} onChange={e=>{d.date=e.target.value||null;refresh()}}/></label>
 {group(d.items)}</details>)}
 <Button onClick={()=>save(draft)}>حفظ التعديلات</Button> <Button variant="secondary" onClick={cancel}>إلغاء</Button>
 </fieldset>
}
