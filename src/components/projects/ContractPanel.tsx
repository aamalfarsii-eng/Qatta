"use client";
import { ask } from "@/lib/dialog";
import {useState} from "react";
import type {EventBundle,ExpenseItem} from "@/types/budget";
import {contractProgress,contractTotals,type Agreement} from "@/lib/contract";
import {createItem} from "@/lib/factory";
import {itemActualBase,itemPlannedBase,toBase} from "@/lib/accounting";
import {formatMoney} from "@/lib/format";
import {parseAmountInput} from "@/lib/format";
const field="w-full min-w-0 rounded-xl border border-sand-200 bg-white p-2 text-base";
const btn="rounded-xl bg-teal-800 px-3 py-2 text-white disabled:opacity-50";
export function ContractPanel({b,contract:c,update,edit}:{b:EventBundle;contract:Agreement;update:(items:ExpenseItem[])=>void;edit:(i:ExpenseItem)=>void}){
 const currency=b.event.baseCurrency,phases=b.event.phases??[];
 const {items,paid,planned,unallocated,balance}=contractTotals(b,c);
 const fmt=(n:number)=>formatMoney(n,currency);
 const [phase,setPhase]=useState(c.phase??""),[value,setValue]=useState(""),[date,setDate]=useState(""),[existing,pick]=useState("");
 const vendor=c.contractor?.trim()||c.title;
 const avail=b.items.filter(i=>!i.contractId);
 const selected=avail.find(i=>i.id===existing);
 const amount=selected?itemPlannedBase(selected,currency):toBase(parseAmountInput(value)??0,1,currency);
 const valid=amount>0&&unallocated!=null&&toBase(amount-unallocated,1,currency)<=0&&(!phase||phases.some(p=>p.id===phase));
 async function assign(){
  if(!valid||existing&&!selected)return;
  if(selected){
   if(!(await ask("ربط البند الحالي بالعقد دون تكراره؟ ستبقى مرحلته ومبالغه كما هي.")))return;
   update(b.items.map(i=>i.id===existing?{...i,contractId:c.id,updatedAt:new Date().toISOString()}:i));
  }else{
   const title=c.title+" · "+(phases.find(p=>p.id===phase)?.title||"دفعة عامة");
   if(avail.some(i=>i.vendor===vendor||i.title===title)&&!(await ask("توجد بنود مشابهة غير مرتبطة. راجعها أولاً لتجنب التكرار. هل تريد إنشاء بند جديد؟")))return;
   update([...b.items,createItem(b.event,{title,vendor,contractId:c.id,categoryKey:b.categories[0]?.key??"supplies",plannedAmount:amount,status:"planned",phaseId:phase||null,dueDate:date||null})]);
  }
  setValue("");setDate("");pick("");
 }
 return <div className="rounded-xl bg-sand-50 p-3">
 <b>{vendor}</b>
 <div className="my-2 grid grid-cols-2 gap-2 text-xs">{[["قيمة العقد",c.amount],["الموزع",planned],["المدفوع",paid],[balance!=null&&balance<0?"زيادة مدفوعة":"المتبقي من العقد",balance]].map(([label,n])=><div key={label}>{label}<bdi className="block font-bold">{typeof n==="number"?fmt(Math.abs(n)):"غير محدد"}</bdi></div>)}</div>
 <p className={unallocated!=null&&unallocated<0?"n-down":""}>{unallocated==null?"أدخل قيمة العقد قبل التوزيع":(unallocated<0?"تجاوز التوزيع ":"غير موزّع ")+fmt(Math.abs(unallocated))}</p>
 {contractProgress(b,c).map(({phase,progress,paidPercent,planned,paid,over})=>
 <section key={phase.id} className="my-2 rounded-xl border border-sand-200 p-2 text-sm break-words">
  <strong>{phase.title}</strong>
  <p>مدفوع {fmt(paid)} من {fmt(planned)} {paidPercent!=null&&<bdi>({paidPercent}%)</bdi>}</p>
  <p>إنجاز المرحلة حسب المهام · {progress==null?"غير محدد":progress+"%"}</p>
  {over?<p className="n-down">تجاوز المدفوع مخصص المرحلة في العقد</p>:
   progress!=null&&paidPercent!=null&&paidPercent>progress&&<p>الدفع يسبق الإنجاز. راجع شروط الدفعة المقدمة.</p>}
 </section>)}
 {items.map(i=><div key={i.id} className="border-b border-sand-200 py-2">
 <button className="w-full text-start" onClick={()=>edit(i)}>
 <strong>{phases.find(p=>p.id===i.phaseId)?.title||"بدون مرحلة"}</strong> · {i.title}
 <small className="block">المخطط {fmt(itemPlannedBase(i,currency))} · المدفوع {fmt(itemActualBase(i,currency)??0)}</small>
 <span className="font-bold text-teal-800">تعديل أو تسجيل سداد</span></button>
 <button className="mt-2 text-xs underline" onClick={async ()=>{if((await ask("فك الربط فقط؟ سيبقى البند في ميزانية المشروع.")))update(b.items.map(x=>x.id===i.id?{...x,contractId:null,updatedAt:new Date().toISOString()}:x))}}>فك الربط</button>
 </div>)}
 {unallocated!=null&&unallocated>0&&<details className="mt-3">
 <summary className="cursor-pointer font-bold text-teal-800">توزيع دفعة أو ربط مصروف</summary>
 <div className="mt-2 space-y-2">
 <select className={field} aria-label="نوع الربط" value={existing} onChange={e=>pick(e.target.value)}>
 <option value="">إنشاء دفعة مخططة</option>
 {avail.map(i=><option key={i.id} value={i.id}>ربط · {i.title} · {fmt(itemPlannedBase(i,currency))}</option>)}</select>
 {!existing&&<>
 <label className="block">المرحلة<select className={field} value={phase} onChange={e=>setPhase(e.target.value)}><option value="">بدون مرحلة</option>{phases.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
 <label className="block">المبلغ ({currency})<input className={field} inputMode="decimal" dir="ltr" value={value} onChange={e=>setValue(e.target.value)}/></label>
 <button className="underline" onClick={()=>setValue(String(unallocated))}>استخدام كامل غير الموزّع</button>
 <label className="block">تاريخ الاستحقاق<input type="date" className={field} value={date} onChange={e=>setDate(e.target.value)}/></label></>}
 {amount>unallocated&&<p className="n-down">المبلغ يتجاوز غير الموزع.</p>}
 <button className={btn} disabled={!valid} onClick={assign}>{existing?"ربط البند":"إضافة للميزانية"}</button>
 </div></details>}
 </div>
}
