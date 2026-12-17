"use client";
import { Icon } from "../Icon";
import { tell } from "@/lib/dialog";
import {useEffect,useState,useRef} from "react";
import {createPortal} from "react-dom";
import type {EventBundle} from "@/types/budget";
import type {projectReport} from "@/lib/projectReport";
import {getSupabase} from "@/lib/supabase";
import {formatMoney} from "@/lib/format";
import {projectProgress} from "@/lib/project";
import {langHeaders} from "@/lib/i18n";
type Props={bundle:EventBundle;r:ReturnType<typeof projectReport>};
const progress=(b:EventBundle)=>Math.round(100*projectProgress(b.event.phases??[],b.tasks??[]));
export function Analysis({bundle,r,topic,keep}:Props&{topic:number;keep:(v:string)=>void}){
 const [ok,setOk]=useState(false);
 const [busy,setBusy]=useState(false),[answer,setAnswer]=useState("");
 const active=useRef<AbortController|null>(null);
 const body=JSON.stringify({id:bundle.event.id,currency:bundle.event.baseCurrency,topic,stats:{
  budget:r.totals.plannedWithContingency,actual:r.totals.actualTotal,forecast:r.forecast,remaining:r.remaining,overdueAmount:r.lateAmount,lateTasks:r.lateTasks.length,review:r.review.length,latePhases:r.timeline.filter(p=>p.late).length,undatedPayments:r.payments.filter(p=>!p.dueDate).length,progress:progress(bundle)
 }});
 useEffect(()=>{setOk(false);setBusy(false);setAnswer("");return ()=>{active.current?.abort();active.current=null}},[body]);
 async function analyze(){
  const ctl=new AbortController();active.current=ctl;
  setOk(false);setBusy(true);setAnswer("");
  const timer=setTimeout(()=>ctl.abort(),25000);
  try{
   const token=(await getSupabase()?.auth.getSession())?.data.session?.access_token;
   if(ctl.signal.aborted)return;
   if(!token){setAnswer("سجّل الدخول بحسابك السحابي لاستخدام التحليل.");return}
   const res=await fetch("/api/project-analysis",{method:"POST",body,signal:ctl.signal,headers:{"Content-Type":"application/json",Authorization:"Bearer "+token,...langHeaders()}});
   const data=await res.json();
   if(!ctl.signal.aborted)setOk(res.ok);
   if(!ctl.signal.aborted)setAnswer(res.ok?data.answer:res.status===429?"انتظر 12 ثانية ثم أعد المحاولة.":res.status===403?"التحليل متاح لمالك المشروع ومديره.":res.status===401?"أعد تسجيل الدخول.":"تعذر التحليل السحابي. التوصية المحلية متاحة أعلاه.");
  }catch{if(!ctl.signal.aborted)setAnswer("تعذر الاتصال. حاول مجددًا.")}
  finally{clearTimeout(timer);if(active.current===ctl){setBusy(false);if(ctl.signal.aborted)setAnswer("انتهت مهلة الاتصال.")}}
 }
 return <div className="mt-3 border-t border-sand-200 pt-3">
 <p className="text-xs">عند الطلب تُرسل مؤشرات المشروع المالية والتنفيذية للذكاء الاصطناعي دون الأسماء أو ملفات الفواتير.</p>
 <button disabled={busy} onClick={analyze} className="my-2 rounded-xl bg-teal-800 px-3 py-2 text-white">{busy?"جارٍ التحليل…":"تحليل بالذكاء الاصطناعي"}</button>
 <p role="status" className="whitespace-pre-wrap break-words">{answer}</p>{ok&&answer&&<button className="py-2 font-bold text-teal-800" onClick={()=>keep(answer)}>مراجعة وحفظ التوصية</button>}</div>
}

export function ProjectPrint({bundle,r}:Props){
 const [open,setOpen]=useState(false);
 const money=(n:number)=>formatMoney(n,bundle.event.baseCurrency);
 useEffect(()=>{
  if(!open)return;
  const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setOpen(false)};
  document.addEventListener("keydown",close);
  const before=document.body.style.overflow;
  document.body.style.overflow="hidden";
  return ()=>{document.body.style.overflow=before;document.removeEventListener("keydown",close)};
 },[open]);
 function table(title:string,labels:string[],rows:string[][]){
  return rows.length?<><h3>{title}</h3><table><thead><tr>{labels.map(l=><th key={l}>{l}</th>)}</tr></thead>
  <tbody>{rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}><bdi>{v}</bdi></td>)}</tr>)}</tbody></table></>:null
 }
 const [exporting,setExporting]=useState(false);
 async function excel(){
  setExporting(true);
  try{
   const {projectWorkbook}=await import("@/lib/projectWorkbook");
   const blob=new Blob([new Uint8Array(projectWorkbook(bundle,r))],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
   const link=document.createElement("a");
   link.href=URL.createObjectURL(blob);
   link.download="حسبة-"+r.day+".xlsx";
   link.click();
   setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }catch{void tell("تعذر إنشاء ملف Excel. تحقق من الاتصال وأعد المحاولة.")}
  finally{setExporting(false)}
 }
 const cost=(x:{planned:number;spent:number;due:number})=>[money(x.planned),money(x.spent),money(x.due)];
 return <><button className="press inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-teal-800 px-3 text-xs font-bold text-white" onClick={()=>setOpen(true)}><Icon name="file" size={15}/>تقرير PDF</button>
 <button type="button" disabled={exporting} className="press inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-teal-800 px-3 text-xs font-bold text-teal-900" onClick={excel}><Icon name="grid" size={15}/>{exporting?"جارٍ التجهيز…":"تقرير Excel"}</button>
 {open&&createPortal(<div id="project-paper" role="dialog" aria-modal="true" aria-label="معاينة تقرير المشروع" dir="rtl">
 <style>{`
 #project-paper{position:fixed;inset:0;z-index:2147483646;overflow:auto;background:#eaf0f4;color:#16324b;font:14px/1.7 Arial,sans-serif;overscroll-behavior:contain}
 #project-paper article{max-width:810px;margin:auto;background:white;padding:clamp(12px,4vw,36px);overflow-wrap:anywhere}
 #project-paper nav{position:sticky;top:0;background:#133751;color:white;display:flex;justify-content:space-between;padding:14px}
 #project-paper h2{font-size:24px;font-weight:bold;border-bottom:3px solid #d7ae55;padding-bottom:10px}
 #project-paper h3{margin:18px 0 6px;font-size:17px;font-weight:bold;color:#126560;break-after:avoid}
 #project-paper table{border-collapse:collapse;table-layout:fixed;width:100%;font-size:clamp(11px,2vw,14px)}
 #project-paper th,#project-paper td{text-align:right;padding:6px;border-bottom:1px solid #dce6ec}
 #project-paper th{background:#e7f2f2}
 #project-paper tr{break-inside:avoid}
 #project-paper section{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:14px auto}
 #project-paper section div{padding:9px;background:#f1f5fa}
 #project-paper b{display:block;font-size:16px}
 @media print{
 @page{size:A4;margin:14mm}
 html,body{height:auto!important;overflow:visible!important;background:white!important}
 body>*:not(#project-paper),#project-paper nav{display:none!important}
 #project-paper{position:static;overflow:visible;background:white;print-color-adjust:exact}
 #project-paper article{max-width:none;padding:0}
 #project-paper table{font-size:12px}
 }`}</style>
 <nav><button autoFocus onClick={()=>window.print()}>طباعة أو حفظ بصيغة PDF</button><button onClick={()=>setOpen(false)}>إغلاق ×</button></nav>
 <article>
 <p>حسبة  /  تقرير المشروع  ·  {r.day}</p>
 <h2>{bundle.event.name}</h2>
 <section>{[["الميزانية مع الاحتياطي",money(r.totals.plannedWithContingency)],["المصروف الفعلي",money(r.totals.actualTotal)],["المتبقي المخطط",money(r.remaining)],["التكلفة المتوقعة",money(r.forecast)],["نسبة الإنجاز",progress(bundle)+"٪"],[r.gap>0?"التجاوز المتوقع":"المتاح بعد المتوقع",money(Math.abs(r.gap))]].map(([k,v])=><div key={k}>{k}<b><bdi>{v}</bdi></b></div>)}</section>
 <p>التكلفة المتوقعة تشمل الفعلي والمتبقي المخطط. الدفعات التي تجاوزت الموعد جزء من المتبقي وقيمتها {money(r.lateAmount)}.</p>
 {table("المراحل",["المرحلة","الإنجاز","المخطط","الفعلي","المتبقي"],[...r.timeline.map(p=>[p.title+(p.late?" · متأخرة":""),p.progress+"٪",...cost(p)]),...(r.unassigned?[["دون مرحلة","—",...cost(r.unassigned)]]:[])])}
 {table("المهام التي تتطلب متابعة",["المهمة","الحالة","الموعد"],[...r.lateTasks,...r.review].map(t=>[t.title,t.status==="review"?"للاعتماد":"متأخرة",t.dueDate||"—"]))}
 {table("المقاولون والجهات",["الجهة","المخطط","الفعلي","المتبقي"],r.vendors.map(v=>[v.name||"دون جهة",...cost(v)]))}
 {table("الدفعات المفتوحة",["البند","الجهة","الموعد","المتبقي"],r.payments.map(i=>[i.title,i.vendor||"—",i.dueDate||"—",money(r.due(i))]))}
 </article></div>,document.body)}</>
}
