"use client";
import { ask } from "@/lib/dialog";
import {useState} from "react";
import type {EventBundle,ExpenseItem} from "@/types/budget";
import {contractProgress,contractTotals,progressClaim,withChanges,type Agreement} from "@/lib/contract";
import {getLang,t} from "@/lib/i18n";
import {printHtml,tablePrintHtml} from "@/lib/tableExport";
import {createItem} from "@/lib/factory";
import {itemActualBase,itemPlannedBase,toBase} from "@/lib/accounting";
import {formatMoney} from "@/lib/format";
import {parseAmountInput} from "@/lib/format";
const field="w-full min-w-0 rounded-xl border border-sand-200 bg-white p-2 text-base";
const btn="rounded-xl bg-teal-800 px-3 py-2 text-white disabled:opacity-50";
export function ContractPanel({b,contract:base,update,edit,changes=[]}:{b:EventBundle;contract:Agreement;update:(items:ExpenseItem[])=>void;edit:(i:ExpenseItem)=>void;changes?:{id:string;title:string;amount:number|null}[]}){
 // أوامر التغيير (الأعمال الإضافية المسجلة بمبلغ لنفس المقاول) ترفع قيمة العقد
 const priced=changes.filter(x=>x.amount!=null&&x.amount!==0);
 const c=withChanges(base,priced);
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
 {priced.length>0&&<div className="my-2 rounded-xl border border-sand-200 p-2 text-xs">
  <b className="block">أوامر التغيير ({priced.length})</b>
  {priced.map(x=><p key={x.id}>{x.title.replace(/^عمل إضافي · /,"")} · <bdi>{fmt(x.amount!)}</bdi></p>)}
  {base.amount!=null&&<p className="mt-1 text-ink-500">القيمة الأصلية <bdi>{fmt(base.amount)}</bdi> · بعد التغييرات <bdi>{fmt(c.amount!)}</bdi></p>}
 </div>}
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
 {items.length>0&&<Claim b={b} c={c} vendor={vendor} update={update}/>}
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

/** مستخلص للمراجعة: نسبة إنجاز لكل مرحلة (الافتراضي إنجاز المهام) ومحتجز، ثم صافي مقترح يُطبع أو يُضاف دفعةً مخططة */
function Claim({b,c,vendor,update}:{b:EventBundle;c:Agreement;vendor:string;update:(items:ExpenseItem[])=>void}){
 const currency=b.event.baseCurrency;
 const fmt=(n:number)=>formatMoney(n,currency);
 const defaults=Object.fromEntries(contractProgress(b,c).map(r=>[r.phase.id,r.progress??0]));
 const [pct,setPct]=useState<Record<string,string>>({});
 const [ret,setRet]=useState("0");
 const percents=Object.fromEntries(Object.entries({...defaults,...Object.fromEntries(Object.entries(pct).map(([k,v])=>[k,parseAmountInput(v)??0]))}));
 const retention=parseAmountInput(ret)??0;
 const r=progressClaim(b,c,percents,retention);
 const n=b.items.filter(i=>i.contractId===c.id&&/مستخلص|claim/i.test(i.title)).length+1;
 const label=(row:{title:string})=>row.title||t("بدون مرحلة");
 return <details className="mt-3">
 <summary className="cursor-pointer font-bold text-teal-800">مستخلص (مطالبة دفعة)</summary>
 <div className="mt-2 space-y-2 text-sm">
 <p className="text-xs text-ink-500">نسبة الإنجاز المعتمدة لكل مرحلة، والافتراضي إنجاز المهام. النتيجة اقتراح تراجعه قبل الدفع.</p>
 {r.rows.map(row=><label key={row.phaseId??"none"} className="flex items-center gap-2">
  <span className="min-w-0 flex-1 truncate">{label(row)} · <bdi className="text-xs text-ink-500">{fmt(row.planned)}</bdi></span>
  <input className="w-20 rounded-xl border border-sand-200 bg-white p-2 text-center" inputMode="decimal" dir="ltr" aria-label={"نسبة إنجاز "+label(row)} value={pct[row.phaseId??""]??String(row.percent)} onChange={e=>setPct({...pct,[row.phaseId??""]:e.target.value})}/>%
 </label>)}
 <label className="flex items-center gap-2"><span className="flex-1">المحتجز (ضمان حسن التنفيذ)</span>
  <input className="w-20 rounded-xl border border-sand-200 bg-white p-2 text-center" inputMode="decimal" dir="ltr" value={ret} onChange={e=>setRet(e.target.value)}/>%</label>
 <div className="grid grid-cols-2 gap-1 rounded-xl bg-white p-2 text-xs">
  <span>قيمة الأعمال المنجزة</span><bdi className="text-end font-bold">{fmt(r.earned)}</bdi>
  <span>المحتجز</span><bdi className="text-end">− {fmt(r.retention)}</bdi>
  <span>المدفوع سابقًا</span><bdi className="text-end">− {fmt(r.paid)}</bdi>
  <span className="font-bold">صافي المستخلص</span><bdi className={"text-end font-bold "+(r.net<0?"n-down":"text-teal-800")}>{fmt(r.net)}</bdi>
 </div>
 {r.net<0&&<p className="n-down text-xs">المدفوع أكثر من المستحق حسب الإنجاز.</p>}
 <div className="grid grid-cols-2 gap-2">
  <button className="rounded-xl border border-teal-800 px-3 py-2 text-teal-800" onClick={()=>printHtml(tablePrintHtml({
   title:t("مستخلص رقم {n}",{n})+" · "+vendor, subtitle:b.event.name+" · "+c.title,
   head:[t("المرحلة"),t("المخطط"),t("الإنجاز"),t("المستحق"),t("المدفوع")],
   rows:[...r.rows.map(x=>[label(x),fmt(x.planned),x.percent+"%",fmt(x.earned),fmt(x.paid)]),[t("المحتجز"),"",retention+"%","− "+fmt(r.retention),""]],
   foot:[t("صافي المستخلص"),"","",fmt(r.net),""], lang:getLang()}))}>PDF</button>
  <button className={btn} disabled={r.net<=0} onClick={async ()=>{
   if(!(await ask(t("إضافة دفعة مخططة بقيمة {v} باسم «مستخلص رقم {n}»؟",{v:fmt(r.net),n}))))return;
   update([...b.items,createItem(b.event,{title:c.title+" · "+t("مستخلص رقم {n}",{n}),vendor,contractId:c.id,categoryKey:b.categories[0]?.key??"supplies",plannedAmount:r.net,status:"planned",phaseId:null,dueDate:null})]);
  }}>إضافة كدفعة</button>
 </div>
 </div></details>;
}
