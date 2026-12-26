"use client";
import { ask, askText } from "@/lib/dialog";
import {useEffect,useState} from "react";
import {getSupabase} from "@/lib/supabase";
import {uuid} from "@/lib/ids";
import {CLAIM_STATUS,claimActions,nextClaimNumber,toClaim,type ClaimSnapshot,type ClaimStatus,type SavedClaim} from "@/lib/claims";
import type {EventBundle,ExpenseItem} from "@/types/budget";
import {claimNow,claimNumberIn,claimPayments,contractProgress,contractTotals,progressClaim,withChanges,type Agreement} from "@/lib/contract";
import {getLang,t} from "@/lib/i18n";
import {printHtml,tablePrintHtml} from "@/lib/tableExport";
import {createItem} from "@/lib/factory";
import {itemActualBase,itemPlannedBase,toBase} from "@/lib/accounting";
import {formatDate,formatMoney} from "@/lib/format";
import {parseAmountInput} from "@/lib/format";
const field="w-full min-w-0 rounded-xl border border-sand-200 bg-surface p-2 text-base";
const btn="rounded-xl bg-teal-800 px-3 py-2 text-white disabled:opacity-50";
type Change={id:string;title:string;amount:number|null};
export function ContractPanel({b,contract:base,update,edit,changes=[],pending=[]}:{b:EventBundle;contract:Agreement;update:(items:ExpenseItem[])=>void;edit:(i:ExpenseItem)=>void;changes?:Change[];pending?:Change[]}){
 // أوامر التغيير المعتمدة المرتبطة بهذا العقد ترفع قيمته، والمعلّقة تُعرض ولا تُحسب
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
 {pending.length>0&&<div className="my-2 rounded-xl border border-sand-200 p-2 text-xs">
  <b className="block">أوامر تغيير بانتظار الموافقة ({pending.length})</b>
  {pending.map(x=><p key={x.id}>{x.title.replace(/^عمل إضافي · /,"")} · <bdi>{fmt(x.amount!)}</bdi></p>)}
  <p className="mt-1 text-ink-500">لا تدخل في قيمة العقد حتى تُعتمد من قسم التوثيق.</p>
 </div>}
 <p className={unallocated!=null&&unallocated<0?"n-down":""}>{unallocated==null?"أدخل قيمة العقد قبل التوزيع":<><span>{unallocated<0?"تجاوز التوزيع":"غير موزّع"}</span> <bdi>{fmt(Math.abs(unallocated))}</bdi></>}</p>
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

/** مستخلص للمراجعة: نسبة إنجاز لكل مرحلة (الافتراضي إنجاز المهام) ومحتجز، ثم صافي مقترح.
 * بعد ترحيل 202612190003 يُحفظ ويُرفع للاعتماد، ويعتمده مالك المشروع، والمعتمد وحده يُضاف دفعة. */
function Claim({b,c,vendor,update}:{b:EventBundle;c:Agreement;vendor:string;update:(items:ExpenseItem[])=>void}){
 const currency=b.event.baseCurrency;
 const fmt=(n:number)=>formatMoney(n,currency);
 const defaults=Object.fromEntries(contractProgress(b,c).map(r=>[r.phase.id,r.progress??0]));
 const [pct,setPct]=useState<Record<string,string>>({});
 const [ret,setRet]=useState("0");
 const percents=Object.fromEntries(Object.entries({...defaults,...Object.fromEntries(Object.entries(pct).map(([k,v])=>[k,parseAmountInput(v)??0]))}));
 const retention=parseAmountInput(ret)??0;
 const r=progressClaim(b,c,percents,retention);
 const legacy=b.items.reduce((m,i)=>i.contractId===c.id?Math.max(m,claimNumberIn(i.title)??0):m,0);
 const label=(row:{title:string})=>row.title||t("بدون مرحلة");
 const store=useClaims(b.event.id,c.id);
 const n=store.ready?nextClaimNumber(store.claims,legacy):legacy+1;
 const snap=(number:number,x:typeof r,percent:number):ClaimSnapshot=>({v:1,number,rows:x.rows,retentionPercent:percent,earned:x.earned,retention:x.retention,paid:x.paid,net:x.net});
 const snapshot=(number:number)=>snap(number,r,retention);
 const paidFor=(number:number)=>b.items.some(i=>i.contractId===c.id&&claimNumberIn(i.title)===number);
 // مستخلص مرفوع أو معتمد لم يُضف دفعة بعد لا يظهر في المدفوع، فمستخلص جديد فوقه يطالب بنفس العمل مرتين
 // معتمد غطّت المدفوعات المسجلة كل مستحقه لا ينتظر شيئًا
 const unpaid=(x:SavedClaim)=>x.status==="approved"&&!paidFor(x.snapshot?.number??0)&&(!x.snapshot||claimNow(b,c,x.snapshot).net>0);
 const waitingIn=(claims:SavedClaim[],except?:string)=>claims.find(x=>x.id!==except&&(x.status==="submitted"||unpaid(x)));
 const waitText=(x:SavedClaim)=>x.status==="submitted"?t("«{x}» بانتظار الاعتماد. ارفع التالي بعد البت فيه.",{x:x.title}):t("«{x}» معتمد ولم يُضف كدفعة. أضفه أولًا حتى لا يُطالب به مرتين.",{x:x.title});
 const waiting=waitingIn(store.claims);
 const claimTitle=(number:number)=>t("مستخلص رقم {n}",{n:number});
 const pdf=(s:ClaimSnapshot,stamp?:string)=>printHtml(tablePrintHtml({
   title:claimTitle(s.number)+" · "+vendor, subtitle:b.event.name+" · "+c.title+(stamp?" · "+stamp:""),
   head:[t("المرحلة"),t("المخطط"),t("الإنجاز"),t("المستحق"),t("المدفوع")],
   rows:[...s.rows.map(x=>[label(x),fmt(x.planned),x.percent+"%",fmt(x.earned),fmt(x.paid)]),[t("المحتجز"),"",s.retentionPercent+"%","− "+fmt(s.retention),""]],
   foot:[t("صافي المستخلص"),"","",fmt(s.net),""], lang:getLang()}));
 const addPayment=async(s:ClaimSnapshot)=>{
  const {number,net}=s;
  if(paidFor(number))return;
  const {items,payments}=claimPayments(b,c,s);
  if(!payments.length)return;
  if(store.ready){
   if((await store.paidNumbers()).includes(number)){store.say(t("أُضيفت دفعة هذا المستخلص من جهاز آخر. حدّث الصفحة لتظهر."));return}
   // دفعات سُجلت بعد الاعتماد: لا ندفع نفس العمل مرتين بلا علم
   const left=claimNow(b,c,s).net;
   if(left<=0){store.say(t("المدفوع في العقد يغطي هذا المستخلص، فلا تُضاف له دفعة."));return}
   if(left<net&&!(await ask(t("سُجلت مدفوعات بعد رفع المستخلص، والمستحق الآن {v} بدل {old}. هل تريد إضافة المبلغ المعتمد كاملًا؟",{v:fmt(left),old:fmt(net)}))))return;
  }
  if(!(await ask(t("إضافة دفعة مخططة بقيمة {v} باسم «مستخلص رقم {n}»؟",{v:fmt(net),n:number}))))return;
  const kindOf=(phaseId:string|null)=>b.items.find(i=>i.contractId===c.id&&(i.phaseId??null)===phaseId)?.categoryKey??b.categories[0]?.key??"supplies";
  update([...items,...payments.map(p=>createItem(b.event,{title:c.title+" · "+claimTitle(number)+(payments.length>1?" · "+(p.title||t("بدون مرحلة")):""),vendor,contractId:c.id,categoryKey:kindOf(p.phaseId),plannedAmount:p.amount,status:"planned",phaseId:p.phaseId,dueDate:null}))]);
 };
 /** رفع أو حفظ مستخلص جديد برقم وحالة مقروءين الآن، لا من نسخة الشاشة */
 const createClaim=async(status:"draft"|"submitted")=>{
  const claims=await store.refresh();
  if(!claims)return;
  const w=status==="submitted"?waitingIn(claims):undefined;
  if(w){store.say(waitText(w));return}
  const number=nextClaimNumber(claims,legacy);
  if(status==="submitted"&&!(await ask(t("رفع «مستخلص رقم {n}» بقيمة {v} لاعتماد مالك المشروع؟",{n:number,v:fmt(r.net)}))))return;
  await store.create(claimTitle(number),snapshot(number),status);
 };
 /** المسودة قد تكون أقدم من مستخلص اعتُمد ودُفع بعدها، فتُرفع بالمستحق الآن وليس بأرقام يوم حفظها */
 const submitDraft=async(id:string)=>{
  const claims=await store.refresh();
  if(!claims)return;
  const cl=claims.find(x=>x.id===id);
  if(cl?.status!=="draft"){store.say(t("تغيّر المستخلص من جهاز آخر، وهذي آخر حالة له."));return}
  const w=waitingIn(claims,id);
  if(w){store.say(waitText(w));return}
  const now=cl.snapshot?claimNow(b,c,cl.snapshot):r;
  if(now.net<=0){store.say(t("لا يوجد مستحق جديد في «{x}» بعد المدفوع والمعتمد. عدّل نسب الإنجاز ثم اضغط «تحديث بالأرقام الحالية».",{x:cl.title}));return}
  const mine=cl.snapshot?.number;
  const number=mine&&!paidFor(mine)&&!claims.some(x=>x.id!==id&&x.snapshot?.number===mine)?mine:nextClaimNumber(claims,legacy);
  const title=number===mine?cl.title:claimTitle(number);
  if(!(await ask(now.net===cl.net?t("رفع «{x}» بقيمة {v} لاعتماد مالك المشروع؟",{x:title,v:fmt(now.net)}):t("تغيّر المستحق منذ حفظ المسودة من {old} إلى {v}. رفع «{x}» بالقيمة الجديدة؟",{x:title,v:fmt(now.net),old:fmt(cl.net)}))))return;
  await store.submit(cl,title,snap(number,now,cl.snapshot?.retentionPercent??retention));
 };
 const approve=async(id:string)=>{
  const claims=await store.refresh();
  if(!claims)return;
  const cl=claims.find(x=>x.id===id);
  if(cl?.status!=="submitted"){store.say(t("تغيّر المستخلص من جهاز آخر، وهذي آخر حالة له."));return}
  const w=claims.find(x=>x.id!==id&&unpaid(x));
  if(w){store.say(waitText(w));return}
  const left=cl.snapshot?claimNow(b,c,cl.snapshot).net:cl.net;
  if(left<cl.net){store.say(t("المستحق الآن {v} أقل من قيمة «{x}». ارفضه ليُحدَّث ثم يُرفع من جديد.",{v:fmt(Math.max(0,left)),x:cl.title}));return}
  if(await ask(t("اعتماد «{x}» بصافي {v}؟ بعد الاعتماد لا يمكن تعديله.",{x:cl.title,v:fmt(cl.net)})))await store.setStatus(cl,"approved");
 };
 return <details className="mt-3">
 <summary className="cursor-pointer font-bold text-teal-800">مستخلص (مطالبة دفعة)</summary>
 <div className="mt-2 space-y-2 text-sm">
 <p className="text-xs text-ink-500">نسبة الإنجاز المعتمدة لكل مرحلة، والافتراضي إنجاز المهام. النتيجة اقتراح تراجعه قبل الدفع.</p>
 {r.rows.map(row=><label key={row.phaseId??"none"} className="flex items-center gap-2">
  <span className="min-w-0 flex-1 truncate">{label(row)} · <bdi className="text-xs text-ink-500">{fmt(row.planned)}</bdi></span>
  <input className="w-20 rounded-xl border border-sand-200 bg-surface p-2 text-center" inputMode="decimal" dir="ltr" aria-label={"نسبة إنجاز "+label(row)} value={pct[row.phaseId??""]??String(row.percent)} onChange={e=>setPct({...pct,[row.phaseId??""]:e.target.value})}/>%
 </label>)}
 <label className="flex items-center gap-2"><span className="flex-1">المحتجز (ضمان حسن التنفيذ)</span>
  <input className="w-20 rounded-xl border border-sand-200 bg-surface p-2 text-center" inputMode="decimal" dir="ltr" value={ret} onChange={e=>setRet(e.target.value)}/>%</label>
 <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-2 text-xs">
  <span>قيمة الأعمال المنجزة</span><bdi className="text-end font-bold">{fmt(r.earned)}</bdi>
  <span>المحتجز</span><bdi className="text-end">− {fmt(r.retention)}</bdi>
  <span>المدفوع والمعتمد سابقًا</span><bdi className="text-end">− {fmt(r.paid)}</bdi>
  <span className="font-bold">صافي المستخلص</span><bdi className={"text-end font-bold "+(r.net<0?"n-down":"text-teal-800")}>{fmt(r.net)}</bdi>
 </div>
 {r.net<0&&<p className="n-down text-xs">المدفوع أكثر من المستحق حسب الإنجاز.</p>}
 <div className="grid grid-cols-2 gap-2">
  <button className="rounded-xl border border-teal-800 px-3 py-2 text-teal-800" onClick={()=>pdf(snapshot(n),t("مسودة غير معتمدة"))}>PDF</button>
  {store.ready
   ?<button className={btn} disabled={r.net<=0||store.busy||!!waiting} onClick={()=>void createClaim("submitted")}>رفع للاعتماد</button>
   :<button className={btn} disabled={r.net<=0} onClick={()=>addPayment(snapshot(n))}>إضافة كدفعة</button>}
 </div>
 {store.ready&&<button className="w-full rounded-xl px-3 py-1.5 text-xs text-teal-800 hover:bg-teal-50 disabled:opacity-50" disabled={r.net<=0||store.busy} onClick={()=>void createClaim("draft")}>حفظ كمسودة</button>}
 {waiting&&<p className="text-xs text-saffron-800">{waitText(waiting)}</p>}
 {store.msg&&<p role="status" className="text-xs text-ink-700">{store.msg}</p>}
 {store.ready&&store.claims.length>0&&<div className="space-y-2 pt-1">
  <p className="text-xs font-bold text-ink-700">المستخلصات المحفوظة</p>
  {store.claims.map(cl=>{
   const can=claimActions(cl,store.isOwner);
   const stamp=cl.decidedAt?t("{s} من {who} في {d}",{s:t(CLAIM_STATUS[cl.status]),who:cl.decidedByName||t("المالك"),d:formatDate(cl.decidedAt.slice(0,10))}):"";
   return <div key={cl.id} className="rounded-xl border border-sand-200 bg-surface p-2.5">
    <div className="flex items-center gap-2">
     <span className="min-w-0 flex-1 truncate font-bold">{cl.title}</span>
     <span className={"shrink-0 rounded-full px-2 py-0.5 text-2xs font-bold "+(cl.status==="approved"?"bg-save-50 text-save-600":cl.status==="rejected"?"bg-over-50 text-over-600":cl.status==="submitted"?"bg-saffron-100 text-saffron-800":"bg-sand-100 text-ink-700")}>{CLAIM_STATUS[cl.status]}</span>
    </div>
    <p className="mt-0.5 text-xs text-ink-500">الصافي <bdi>{fmt(cl.net)}</bdi>{stamp&&<> · {stamp}</>}</p>
    {cl.note&&<p className="mt-1 rounded-lg bg-sand-100 p-1.5 text-xs">ملاحظة المالك: {cl.note}</p>}
    <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
     {cl.snapshot&&<button className="rounded-lg border border-teal-800 px-2.5 py-1 text-teal-800" onClick={()=>pdf(cl.snapshot!,cl.status==="approved"?stamp:t(CLAIM_STATUS[cl.status]))}>PDF</button>}
     {can.submit&&<button className="rounded-lg bg-teal-800 px-2.5 py-1 text-white disabled:opacity-50" disabled={store.busy} onClick={()=>void submitDraft(cl.id)}>رفع للاعتماد</button>}
     {can.edit&&<button className="rounded-lg bg-teal-50 px-2.5 py-1 font-bold text-teal-900 disabled:opacity-50" disabled={store.busy||r.net<=0} onClick={async()=>{if(await ask(t("تحديث «{x}» بالأرقام الحالية ({v})؟",{x:cl.title,v:fmt(r.net)})))await store.refill(cl,snapshot(cl.snapshot?.number??n))}}>تحديث بالأرقام الحالية</button>}
     {can.decide&&<button className="rounded-lg bg-save-600 px-2.5 py-1 font-bold text-white disabled:opacity-50" disabled={store.busy} onClick={()=>void approve(cl.id)}>اعتماد</button>}
     {can.decide&&<button className="rounded-lg border border-over-600 px-2.5 py-1 text-over-600 disabled:opacity-50" disabled={store.busy} onClick={async()=>{const why=await askText(t("سبب الرفض (يظهر لمن رفعه)"));if(why!=null)await store.setStatus(cl,"rejected",why)}}>رفض</button>}
     {can.reopen&&<button className="rounded-lg bg-teal-50 px-2.5 py-1 font-bold text-teal-900 disabled:opacity-50" disabled={store.busy} onClick={()=>store.setStatus(cl,"draft")}>إرجاع مسودة للتعديل</button>}
     {can.pay&&(paidFor(cl.snapshot?.number??0)
       ?<span className="px-1 py-1 text-save-600">✓ أُضيف كدفعة</span>
       :cl.snapshot&&!unpaid(cl)?<span className="px-1 py-1 text-ink-500">مغطّى بمدفوعات العقد</span>
       :<button className="rounded-lg bg-teal-800 px-2.5 py-1 text-white" disabled={!cl.snapshot} onClick={()=>addPayment(cl.snapshot!)}>إضافة كدفعة</button>)}
    </div>
   </div>})}
 </div>}
 </div></details>;
}

/** المستخلصات المحفوظة للعقد. ready=false قبل الترحيل أو في الوضع المحلي، فيرجع السلوك القديم. */
function useClaims(eventId:string,contractId:string){
 const db=getSupabase();
 const [claims,setClaims]=useState<SavedClaim[]>([]);
 const [ready,setReady]=useState(false),[isOwner,setOwner]=useState(false),[busy,setBusy]=useState(false),[msg,say]=useState("");
 const [tick,reload]=useState(0);
 const read=async()=>{
  const {data,error}=await db!.from("project_records").select("*").eq("event_id",eventId).eq("kind","claim").eq("contract_id",contractId).order("updated_at",{ascending:false});
  if(error)throw error;
  return (data as Record<string,unknown>[]).map(toClaim);
 };
 useEffect(()=>{
  if(!db)return;
  let live=true;
  void (async()=>{
   const [found,user,ev]=await Promise.all([
    read(),
    db.auth.getUser(),
    db.from("events").select("owner_id").eq("id",eventId).maybeSingle(),
   ]);
   if(!live)return;
   setClaims(found);
   setOwner(!!user.data.user&&ev.data?.owner_id===user.data.user.id);
   setReady(true);
  })().catch(()=>live&&setReady(false));
  return ()=>{live=false};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[db,eventId,contractId,tick]);
 /** قراءة حديثة قبل أي قرار مالي. null = تعذّرت، ولا نكمل على نسخة قديمة */
 const refresh=async()=>{
  if(!db||busy)return null;
  setBusy(true);say("");
  try{const found=await read();setClaims(found);return found}
  catch{say(t("تعذّر التأكد من آخر حالة للمستخلصات. تحقق من الاتصال وأعد المحاولة."));return null}
  finally{setBusy(false)}
 };
 const run=async(job:()=>PromiseLike<{data:unknown[]|null;error:{message:string}|null}>,ok:string)=>{
  if(!db||busy)return;
  setBusy(true);say("");
  try{const {data,error}=await job();if(!error&&!data?.length){say(t("تغيّر المستخلص من جهاز آخر، وهذي آخر حالة له."));reload(x=>x+1)}else if(error)say(error.message.includes("لمالك")||error.message.includes("معتمد")||error.message.includes("مسودة")?error.message:t("تعذّر الحفظ. راجع الصلاحيات والاتصال."));else{say(ok);reload(x=>x+1)}}
  catch{say(t("تعذّر الاتصال"))}finally{setBusy(false)}
 };
 return {claims,ready,isOwner,busy,msg,say,refresh,
  /** أرقام المستخلصات التي لها دفعة في السحابة الآن (نسخة الشاشة قد لا تعرف دفعة أُضيفت من جهاز آخر) */
  paidNumbers:async()=>{
   const {data}=await db!.from("expense_items").select("title").eq("event_id",eventId).eq("contract_id",contractId);
   return (data??[]).flatMap(x=>claimNumberIn(String(x.title))??[]);
  },
  create:(title:string,s:ClaimSnapshot,status:"draft"|"submitted")=>run(()=>db!.from("project_records").insert({id:uuid(),event_id:eventId,kind:"claim",contract_id:contractId,title,body:JSON.stringify(s),amount:s.net,claim_status:status}).select("id"),status==="submitted"?t("رُفع للاعتماد"):t("حُفظ كمسودة")),
  refill:(cl:SavedClaim,s:ClaimSnapshot)=>run(()=>db!.from("project_records").update({body:JSON.stringify(s),amount:s.net}).eq("id",cl.id).eq("updated_at",cl.updatedAt).select("id"),t("حُدّث المستخلص")),
  submit:(cl:SavedClaim,title:string,s:ClaimSnapshot)=>run(()=>db!.from("project_records").update({title,body:JSON.stringify(s),amount:s.net,claim_status:"submitted"}).eq("id",cl.id).eq("updated_at",cl.updatedAt).select("id"),t("رُفع للاعتماد")),
  setStatus:(cl:SavedClaim,status:ClaimStatus,note?:string)=>run(()=>db!.from("project_records").update({claim_status:status,...(note!=null?{decision_note:note.trim().slice(0,1000)||null}:{})}).eq("id",cl.id).eq("updated_at",cl.updatedAt).select("id"),t(({approved:"اعتُمد المستخلص",rejected:"رُفض المستخلص",draft:"رجع مسودة للتعديل",submitted:"رُفع للاعتماد"} as Record<ClaimStatus,string>)[status])),
 };
}
