"use client";
import { tell } from "@/lib/dialog";
import {budgetParts,money,invalidSettlementItems,computeTotals,eventDays,itemActualBase,computeTransfers} from "@/lib/accounting";
import {formatMoney} from "@/lib/format";
import {exportCsv} from "@/lib/exportCsv";
import {today} from "@/lib/project";
import type {EventBundle} from "@/types/budget";
import {personalStatement,finalReport,finalReportTable,itinerary} from "@/lib/tripReport";
import {formatDate} from "@/lib/format";
import {bookingsOn,cityOn} from "@/lib/bookings";
import {getLang,t as tr} from "@/lib/i18n";
import {downloadText,printHtml,tableCsv,tablePrintHtml} from "@/lib/tableExport";
export function EventSummaryPanel({bundle:b}:{bundle:EventBundle}){
 const bookings=b.event.bookings??[];
 const e=b.event,t=computeTotals(b),cur=e.baseCurrency,fmt=(n:number)=>formatMoney(n,cur);
 const dated=e.type==="trip"&&e.startDate&&e.endDate&&e.startDate<=e.endDate;
 const days=dated?eventDays(e.startDate,e.endDate):0;
 const now=today();
 const left=days&&now<=e.endDate!?eventDays(now>e.startDate!?now:e.startDate,e.endDate):0;
 const available=budgetParts(b).free;
 const units=money(cur);
 const perDay=left?units.fromCents(Math.floor(units.toCents(available)/left)):0;
 const currencies=[...new Set(b.items.filter(i=>i.actualAmount!=null).map(i=>i.currency))];
 const summary=[tr("الميزانية مع الاحتياطي · {v}",{v:fmt(t.plannedWithContingency)}),tr("الفعلي · {v}",{v:fmt(t.actualTotal)}),tr(t.remainingBudget<0?"التجاوز · {v}":"المتبقي · {v}",{v:fmt(Math.abs(t.remainingBudget))})];
 if(days)summary.push(tr("متوسط الميزانية اليومية · {v}",{v:fmt(t.plannedWithContingency/days)}));
 if(left&&e.budgetMode==="top_down")summary.push(tr("المتاح يوميًا حتى نهاية الرحلة · {v}",{v:fmt(perDay)}));
 for(const c of currencies.filter(c=>c!==cur)){
  const rows=b.items.filter(i=>i.currency===c);
  summary.push(formatMoney(rows.reduce((s,x)=>s+(x.actualAmount??0),0),c)+" ≈ "+fmt(rows.reduce((s,x)=>s+(itemActualBase(x,cur)??0),0)));
 }
 // بطاقات الملخص على الشاشة (النص نفسه يُستخدم في ملف التنزيل)
 const tiles:{label:string;value:string;tone?:"bad"|"good"}[]=[
  {label:"الميزانية مع الاحتياطي",value:fmt(t.plannedWithContingency)},
  {label:"الفعلي",value:fmt(t.actualTotal)},
  {label:t.remainingBudget<0?"التجاوز":"المتبقي",value:fmt(Math.abs(t.remainingBudget)),tone:t.remainingBudget<0?"bad":"good"},
  ...(days?[{label:"متوسط الميزانية اليومية",value:fmt(t.plannedWithContingency/days)}]:[]),
  ...(left&&e.budgetMode==="top_down"?[{label:"المتاح يوميًا حتى نهاية الرحلة",value:fmt(perDay)}]:[]),
 ];
 const fx=currencies.filter(c=>c!==cur).map(c=>{const rows=b.items.filter(i=>i.currency===c);return formatMoney(rows.reduce((s,x)=>s+(x.actualAmount??0),0),c)+" ≈ "+fmt(rows.reduce((s,x)=>s+(itemActualBase(x,cur)??0),0))});
 const used=t.plannedWithContingency>0?Math.min(100,Math.round(100*t.actualTotal/t.plannedWithContingency)):0;
 function spreadsheet(){
  const names=new Map(b.participants.map(p=>[p.id,p.displayName]));
  const csv=exportCsv([
   ["الحدث / Event","البند / Item","العملة / Currency","المخطط / Planned","الفعلي / Actual","الدافع / Paid by","عملة الحدث / Base currency","الفعلي بعملة الحدث / Base actual"],
   ...b.items.map(i=>[e.name,i.title,i.currency,i.plannedAmount,i.actualAmount??"",names.get(i.paidByParticipantId??"")??"",cur,itemActualBase(i,cur)??""])
  ]);
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  a.download=e.name+".csv";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 function download(){
  if(invalidSettlementItems(b).length){void tell(tr("راجع الدافع والمشاركين في قسم القطة قبل تصدير التسويات."));return;}
  const name=(id:string)=>b.participants.find(p=>p.id===id)?.displayName||"—";
  const rows=[e.name,now,...summary,tr("البنود · المخطط · الفعلي · الدافع"),...b.items.map(i=>[i.title,formatMoney(i.plannedAmount,i.currency),i.actualAmount==null?tr("غير مدفوع"):formatMoney(i.actualAmount,i.currency),name(i.paidByParticipantId||"")].join(" | ")),tr("التحويلات المقترحة"),...computeTransfers(b).map(x=>tr("{from} إلى {to} · {v}",{from:name(x.fromParticipantId),to:name(x.toParticipantId),v:fmt(x.amount)}))];
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\uFEFF"+rows.join("\n")],{type:"text/plain;charset=utf-8"}));a.download=tr("ملخص {name}",{name:e.name})+".txt";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }
 const report=finalReport(b);
 const plan=itinerary(b);
 const daily=days?t.plannedWithContingency/days:0;
 function statement(id:string){
  const p=personalStatement(report,id);
  if(!p)return;
  const lines=[p.name, now, ...p.categories.map(c=>tr(c.label)+" · "+fmt(c.amount)),
    tr("تكلفته")+" · "+fmt(p.cost),tr("دفع")+" · "+fmt(p.paid),
    tr(p.transferred<0?"استلم":"حوّل")+" · "+fmt(Math.abs(p.transferred)),
    tr(p.net<0?"عليه":p.net>0?"له":"متساوٍ")+" · "+fmt(Math.abs(p.net))];
  downloadText(lines.join("\n"),tr("كشف فردي")+".txt","text/plain;charset=utf-8");
 }
 function reportExport(kind:"csv"|"pdf"){
  if(kind==="csv"){
   const raw=finalReportTable(report);
   const head=raw.head.map((h,i)=>tr(h)+(i>0?" ("+cur+")":""));
   downloadText(tableCsv(head,[...raw.rows,raw.foot]),e.name+" - "+tr("التقرير الختامي")+".csv");
   return;
  }
  const v=finalReportTable(report,fmt);
  printHtml(tablePrintHtml({title:e.name+" · "+tr("التقرير الختامي"),subtitle:tr("تكلفة كل مشارك حسب القسم، وما دفعه، وتحويلاته (موجب = حوّل، سالب = استلم)، وصافي رصيده (موجب = له، سالب = عليه)"),head:v.head.map(h=>tr(h)),rows:v.rows,foot:v.foot.map(x=>typeof x==="string"?tr(x):x),lang:getLang()}));
 }
 const btn="press inline-flex min-h-10 items-center justify-center rounded-xl border border-sand-200 bg-white px-3 text-sm font-semibold text-ink-900";
 return <details className="rounded-2xl bg-surface p-4 text-sm"><summary className="cursor-pointer font-bold">{e.type==="trip"?"ملخص الرحلة والميزانية اليومية":"تقرير الحدث"}</summary>
 <div className="space-y-3 pt-3">
 <div>
  <div className="mb-1 flex justify-between text-xs text-ink-700"><span>المصروف من الميزانية</span><b className="num">{used}٪</b></div>
  <div className="h-2 overflow-hidden rounded-full bg-sand-100" aria-hidden="true"><div className={"h-full rounded-full "+(t.remainingBudget<0?"bg-over-600":"bg-teal-700")} style={{width:(t.remainingBudget<0?100:used)+"%"}}/></div>
 </div>
 <div className="grid grid-cols-2 gap-2">{tiles.map(x=><div key={x.label} className={"rounded-xl p-2.5 "+(x.tone==="bad"?"bg-over-50 text-over-600":x.tone==="good"?"bg-save-50 text-save-600":"bg-sand-50 text-ink-700")}><p className="text-xs">{x.label}</p><b className="num mt-0.5 block text-base text-current">{x.value}</b></div>)}</div>
 {fx.length>0&&<p className="text-xs text-ink-500">{fx.join(" · ")}</p>}
 {days>0&&(plan.days.some(d=>d.items.length)||bookings.length>0)&&<details aria-label="يومية الرحلة"><summary className="cursor-pointer font-semibold">يومية الرحلة يومًا بيوم</summary>
 <ol className="mt-2 space-y-2">{plan.days.map(d=>{const over=d.index>0&&daily>0&&Math.max(d.actual,d.planned)>daily;return <li key={d.date} className={"rounded-xl border px-3 py-2 "+(d.index===0?"border-dashed":"border-sand-200")}>
  <p className="flex flex-wrap items-baseline justify-between gap-x-2"><b>{d.index>0?`اليوم ${d.index}`:d.date<e.startDate!?"قبل الرحلة":"بعد الرحلة"} · {formatDate(d.date)}{cityOn(bookings,d.date)&&<span className="font-normal text-teal-800" translate="no"> · {cityOn(bookings,d.date)}</span>}</b>{d.items.length>0&&<span className={"num text-xs "+(over?"font-bold text-over-600":"text-ink-500")}>{"المخطط "+fmt(d.planned)+(d.actual?" · الفعلي "+fmt(d.actual):"")}</span>}</p>
  {bookingsOn(bookings,d.date).map(({booking:x,edge})=><p key={x.id+edge} className="text-xs text-teal-900"><bdi>{(edge==="end"?"خروج: ":"")+x.title}{x.startTime&&edge==="start"?" · "+x.startTime:""}</bdi></p>)}
  {d.items.length?d.items.map(x=><p key={x.id} className="flex justify-between gap-2 text-xs"><bdi className="min-w-0 truncate">{x.title}</bdi><span className="num shrink-0">{x.actual!=null?fmt(x.actual):fmt(x.planned)}</span></p>):<p className="text-xs text-ink-500">لا بنود مؤرخة</p>}
  {over&&<p className="text-xs text-over-600">{"فوق متوسط اليوم "+fmt(daily)}</p>}
 </li>})}</ol>
 {plan.undated>0&&<p className="mt-2 text-xs text-ink-500">{`${plan.undated} بند بلا تاريخ. حدّد تاريخ البند ليظهر في يومه.`}</p>}</details>}
 {report.total>0&&b.participants.length>1&&<section aria-label="التقرير الختامي" className="space-y-2 border-t border-sand-100 pt-3">
  <p className="font-bold">التقرير الختامي لكل مشارك</p>
  <ul className="space-y-1.5">{report.people.map(p=><li key={p.participantId} className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-xl bg-sand-50 px-3 py-2">
   <b className="min-w-0 truncate"><bdi>{p.name}</bdi>{p.removed&&<span className="font-normal text-xs text-ink-500"> · محذوف</span>}</b>
   <span className="text-xs text-ink-700">{"تكلفته "+fmt(p.cost)+" · دفع "+fmt(p.paid)+(p.transferred>0?" · حوّل "+fmt(p.transferred):p.transferred<0?" · استلم "+fmt(-p.transferred):"")}</span>
   <span className={p.net<0?"num text-xs font-bold text-over-600":"num text-xs font-bold text-save-600"}>{Math.abs(p.net)<0.005?"متساوٍ":p.net>0?"له "+fmt(p.net):"عليه "+fmt(-p.net)}</span>
   {!report.skipped && <button type="button" className={btn} onClick={()=>statement(p.participantId)}>تنزيل كشف فردي</button>}
  </li>)}</ul>
  {report.skipped>0&&<p className="text-xs text-saffron-800">{`لم يدخل ${report.skipped} بند لأن تقسيمه غير مكتمل. راجعه في القطة.`}</p>}
  <div className="flex gap-2"><button type="button" className={btn} onClick={()=>reportExport("csv")}>Excel</button><button type="button" className={btn} onClick={()=>reportExport("pdf")}>عرض التقرير PDF</button></div>
 </section>}
 {e.type==="trip"&&!days&&<p>حدّد تاريخ البداية والنهاية لحساب الميزانية اليومية.</p>}
 <div className="flex flex-wrap gap-2 border-t border-sand-100 pt-3"><button className="press inline-flex min-h-10 items-center rounded-xl bg-teal-800 px-3 text-sm font-semibold text-white" onClick={download}>تنزيل ملخص البنود والتسويات</button>
 <button type="button" className={btn} onClick={spreadsheet}>تنزيل البنود (CSV)</button></div></div></details>
}
