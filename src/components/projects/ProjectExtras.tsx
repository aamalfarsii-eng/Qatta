"use client";
import { Icon } from "../Icon";
import { tell } from "@/lib/dialog";
import {useEffect,useState,useRef} from "react";
import {createPortal} from "react-dom";
import type {EventBundle} from "@/types/budget";
import type {projectReport} from "@/lib/projectReport";
import {getSupabase} from "@/lib/supabase";
import { canSpend, tellSpent } from "@/lib/points";
import { PointsCost } from "../points/Points";
import {formatMoney} from "@/lib/format";
import {projectProgress} from "@/lib/project";
import {langHeaders} from "@/lib/i18n";
import {pushBack} from "@/lib/backStack";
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
  if(busy||!(await canSpend("project-analysis")))return;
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
   if(!ctl.signal.aborted)setAnswer(res.ok?data.answer:res.status===402?data.error:res.status===429&&data.daily?"وصلت حد التحليل لليوم. يتجدد بكرة.":res.status===429?"انتظر 12 ثانية ثم أعد المحاولة.":res.status===403?"التحليل متاح لمالك المشروع ومديره.":res.status===401?"أعد تسجيل الدخول.":"تعذر التحليل السحابي. التوصية المحلية متاحة أعلاه.");
  }catch{if(!ctl.signal.aborted)setAnswer("تعذر الاتصال. حاول مجددًا.")}
  finally{clearTimeout(timer);if(active.current===ctl){setBusy(false);if(ctl.signal.aborted)setAnswer("انتهت مهلة الاتصال.")}void tellSpent()}
 }
 return <div className="mt-3 border-t border-sand-200 pt-3">
 <p className="text-xs">عند الطلب تُرسل مؤشرات المشروع المالية والتنفيذية للذكاء الاصطناعي دون الأسماء أو ملفات الفواتير.</p>
 <button disabled={busy} onClick={analyze} className="my-2 rounded-xl bg-teal-800 px-3 py-2 text-white">{busy?"جارٍ التحليل…":"تحليل بالذكاء الاصطناعي"} <PointsCost kind="project-analysis"/></button>
 <p role="status" className="whitespace-pre-wrap break-words">{answer}</p>{ok&&answer&&<button className="py-2 font-bold text-teal-800" onClick={()=>keep(answer)}>مراجعة وحفظ التوصية</button>}</div>
}

export function ProjectPrint({bundle,r}:Props){
 const [open,setOpen]=useState(false);
 const release=useRef<(()=>void)|null>(null);
 const money=(n:number)=>formatMoney(n,bundle.event.baseCurrency);
 const close=()=>{const f=release.current;release.current=null;f?.();setOpen(false)};
 useEffect(()=>{
  if(!open)return;
  // زر الرجوع في الجوال يقفل التقرير بدل ما يطلع من التطبيق
  release.current=pushBack(()=>{release.current=null;setOpen(false)});
  const esc=(e:KeyboardEvent)=>{if(e.key==="Escape")close()};
  document.addEventListener("keydown",esc);
  const before=document.body.style.overflow;
  document.body.style.overflow="hidden";
  return ()=>{document.body.style.overflow=before;document.removeEventListener("keydown",esc)};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[open]);
 function table(title:string,labels:string[],rows:string[][]){
  return rows.length?<><h3>{title}</h3><table><thead><tr>{labels.map(l=><th key={l}>{l}</th>)}</tr></thead>
  <tbody>{rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j} data-label={labels[j]}><bdi>{v}</bdi></td>)}</tr>)}</tbody></table></>:null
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
 const pctDone=progress(bundle);
 const stats:[string,string,string][]=[["الميزانية مع الاحتياطي",money(r.totals.plannedWithContingency),"plain"],["المصروف الفعلي",money(r.totals.actualTotal),"plain"],["المتبقي المخطط",money(r.remaining),"plain"],["التكلفة المتوقعة",money(r.forecast),"plain"],[r.gap>0?"التجاوز المتوقع":"المتاح بعد المتوقع",money(Math.abs(r.gap)),r.gap>0?"bad":"good"],["دفعات تجاوزت موعدها",money(r.lateAmount),r.lateAmount>0?"bad":"plain"]];
 return <><button className="press inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-teal-800 px-3 text-xs font-bold text-white" onClick={()=>setOpen(true)}><Icon name="file" size={15}/>تقرير PDF</button>
 <button type="button" disabled={exporting} className="press inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-teal-800 px-3 text-xs font-bold text-teal-900" onClick={excel}><Icon name="grid" size={15}/>{exporting?"جارٍ التجهيز…":"تقرير Excel"}</button>
 {open&&createPortal(<div id="project-paper" role="dialog" aria-modal="true" aria-label="معاينة تقرير المشروع" dir="rtl">
 <style>{`
 #project-paper{position:fixed;inset:0;z-index:2147483646;overflow:auto;background:#eef3f6;color:#16324b;font:14px/1.7 "IBM Plex Sans Arabic",Arial,sans-serif;overscroll-behavior:contain;color-scheme:light}
 #project-paper nav{position:sticky;top:0;z-index:2;background:#123a55;color:white;display:flex;align-items:center;gap:8px;padding:10px 12px;padding-top:max(10px,env(safe-area-inset-top))}
 #project-paper nav button{min-height:44px;border-radius:12px;padding:0 14px;font-weight:700}
 #project-paper nav .back{background:rgba(255,255,255,.14);color:white;display:inline-flex;align-items:center;gap:6px}
 #project-paper nav .print{background:white;color:#123a55;margin-inline-start:auto}
 #project-paper article{max-width:810px;margin:12px auto;background:white;padding:clamp(14px,4vw,36px);overflow-wrap:anywhere;border-radius:18px}
 #project-paper .kicker{margin:0;color:#5b6f80;font-size:12px}
 #project-paper h2{font-size:22px;font-weight:bold;margin:2px 0 12px;color:#0f2d4a}
 #project-paper .bar{height:10px;border-radius:99px;background:#e3ebf0;overflow:hidden;margin:4px 0 2px}
 #project-paper .bar span{display:block;height:100%;background:#126560;border-radius:99px}
 #project-paper .pct{display:flex;justify-content:space-between;font-size:13px;color:#33495c}
 #project-paper h3{margin:22px 0 8px;font-size:16px;font-weight:bold;color:#126560;border-inline-start:4px solid #d7ae55;padding-inline-start:8px;break-after:avoid}
 #project-paper table{border-collapse:collapse;width:100%;font-size:13px}
 #project-paper th,#project-paper td{text-align:right;padding:8px 6px;border-bottom:1px solid #dce6ec;color:#16324b;background:white}
 #project-paper th{background:#e7f2f2;font-weight:700}
 #project-paper tr{break-inside:avoid}
 #project-paper section.stats{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:14px 0}
 #project-paper section.stats div{padding:10px 12px;background:#f3f7fa;border-radius:12px;font-size:12px;color:#4a5f70}
 #project-paper section.stats div.bad{background:#fdecea;color:#8a2a1f}
 #project-paper section.stats div.good{background:#e8f6ef;color:#1d6b45}
 #project-paper section.stats b{display:block;font-size:16px;color:inherit;margin-top:2px}
 #project-paper section.stats div.plain b{color:#0f2d4a}
 #project-paper .note{font-size:12px;color:#5b6f80}
 @media screen and (max-width:640px){
 #project-paper thead{display:none}
 #project-paper table,#project-paper tbody,#project-paper tr,#project-paper td{display:block;width:100%}
 #project-paper tr{border:1px solid #dce6ec;border-radius:12px;margin:0 0 8px;padding:2px 10px;box-sizing:border-box}
 #project-paper td{display:flex;justify-content:space-between;gap:10px;border-bottom:1px solid #eef3f6;padding:6px 0;text-align:left;box-sizing:border-box}
 #project-paper td:last-child{border-bottom:0}
 #project-paper td::before{content:attr(data-label);color:#5b6f80;font-weight:600;text-align:right;flex-shrink:0}
 }
 @media print{
 @page{size:A4;margin:14mm}
 html,body{height:auto!important;overflow:visible!important;background:white!important}
 body>*:not(#project-paper),#project-paper nav{display:none!important}
 #project-paper{position:static;overflow:visible;background:white;print-color-adjust:exact}
 #project-paper article{max-width:none;padding:0;margin:0}
 #project-paper table{font-size:12px}
 }`}</style>
 <nav><button className="back" autoFocus onClick={close}><Icon name="back" size={17}/>رجوع</button><button className="print" onClick={()=>window.print()}>طباعة أو حفظ PDF</button></nav>
 <article>
 <p className="kicker">حسبة · تقرير المشروع · <bdi>{r.day}</bdi></p>
 <h2>{bundle.event.name}</h2>
 <div className="pct"><span>نسبة الإنجاز</span><b><bdi>{pctDone}٪</bdi></b></div>
 <div className="bar" aria-hidden="true"><span style={{width:Math.min(100,Math.max(0,pctDone))+"%"}}/></div>
 <section className="stats">{stats.map(([k,v,tone])=><div key={k} className={tone}>{k}<b><bdi>{v}</bdi></b></div>)}</section>
 <p className="note">التكلفة المتوقعة تشمل الفعلي والمتبقي المخطط. الدفعات التي تجاوزت الموعد جزء من المتبقي.</p>
 {table("المراحل",["المرحلة","الإنجاز","المخطط","الفعلي","المتبقي"],[...r.timeline.map(p=>[p.title+(p.late?" · متأخرة":""),p.progress+"٪",...cost(p)]),...(r.unassigned?[["دون مرحلة","—",...cost(r.unassigned)]]:[])])}
 {table("المهام التي تتطلب متابعة",["المهمة","الحالة","الموعد"],[...r.lateTasks,...r.review].map(t=>[t.title,t.status==="review"?"للاعتماد":"متأخرة",t.dueDate||"—"]))}
 {table("المقاولون والجهات",["الجهة","المخطط","الفعلي","المتبقي"],r.vendors.map(v=>[v.name||"دون جهة",...cost(v)]))}
 {table("الدفعات المفتوحة",["البند","الجهة","الموعد","المتبقي"],r.payments.map(i=>[i.title,i.vendor||"—",i.dueDate||"—",money(r.due(i))]))}
 </article></div>,document.body)}</>
}
