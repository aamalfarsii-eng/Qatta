"use client";
import {ProjectRecords,type SaveTask} from "./ProjectRecords";
import {projectDates} from "@/lib/projectDates";
import {ProjectPrint,Analysis} from "./ProjectExtras";
import {useMemo,useState} from "react";
import type {EventBundle,ExpenseItem} from "@/types/budget";
import {projectReport,vendorKey} from "@/lib/projectReport";
import {VendorDirectory} from "./VendorDirectory";
import {Icon} from "../Icon";
import {formatMoney,formatDate} from "@/lib/format";

export type PaymentAction=(item?:ExpenseItem,vendor?:string)=>void;
export function ProjectOverview({updateItems,add,bundle,edit,openTask,openPhase,tab,setTab}:{updateItems:(items:ExpenseItem[])=>void;add:SaveTask;bundle:EventBundle;edit?:PaymentAction;openTask:(id:string)=>void;openPhase:(id:string)=>void;tab:number;setTab:(n:number)=>void}){
 const [seed,setSeed]=useState("");
 const [files,setFiles]=useState<string[]>([]);
 const [question,setQuestion]=useState(0);
 const r=useMemo(()=>projectReport(bundle),[bundle]);
 const dates=projectDates(r.timeline,r.day);
 const money=(n:number)=>formatMoney(n,bundle.event.baseCurrency);
 const biggest=r.timeline.filter(p=>p.spent>p.planned).sort((a,b)=>(b.spent-b.planned)-(a.spent-a.planned))[0];
 const next=r.payments.find(i=>i.dueDate&&i.dueDate>=r.day);
 const advice=[
   r.lateTasks.length?"راجع أقدم مهمة متأخرة «"+r.lateTasks[0].title+"» مع المسؤول عنها.":r.review.length?"راجع «"+r.review[0].title+"» قبل اعتماد الإنجاز.":r.timeline.find(p=>p.late)?"راجع موعد المرحلة المتأخرة «"+r.timeline.find(p=>p.late)?.title+"».":"لا توجد مهام متأخرة أو معلقة للاعتماد.",
   biggest?"أكبر تجاوز في «"+biggest.title+"» بمقدار "+money(biggest.spent-biggest.planned):r.unassigned?"راجع البنود غير المرتبطة بمرحلة قبل مقارنة التكاليف.":"لا توجد مرحلة تجاوز فعليها المخطط.",
   next?"أقرب دفعة غير متأخرة «"+next.title+"» بمقدار "+money(r.due(next))+" يوم "+formatDate(next.dueDate):r.payments.some(i=>!i.dueDate)?"توجد دفعات بلا تاريخ. حدّد مواعيدها من تبويب الدفعات.":"لا توجد دفعة قادمة بموعد مسجل."
 ];
 const tabs=["المتابعة","المراحل","الدفعات","الجهات"];
 // جهات غير مجدولة: ما لها دفعة مفتوحة. مقاولون مضافون كمشاركين، ملفات جهات بلا بنود، وجهات دفعاتها كلها مسددة
 const scheduled=new Set(r.vendors.filter(v=>v.name&&v.due>0).map(v=>vendorKey(v.name)));
 const unscheduled=[...new Map([...bundle.participants.filter(p=>p.projectRole==="contractor").map(p=>p.displayName),...files,...r.vendors.map(v=>v.name)].filter(n=>n.trim()&&!scheduled.has(vendorKey(n))).map(n=>[vendorKey(n),n.trim()] as const)).values()];
 const tabIcons=["chart","steps","coins","users"];
 const row="flex w-full items-center justify-between gap-2 border-b border-sand-100 py-3 text-start";
 const link="rounded-xl bg-teal-50 px-3 py-2 text-sm font-bold text-teal-800";
 const breakdown=(a:{planned:number;spent:number;due:number})=><div className="mt-2 grid grid-cols-3 gap-1 text-xs text-ink-500">
 {["المخطط","الفعلي","المتبقي للدفع"].map((label,i)=><div key={label}>{label}<bdi className="mt-1 block break-words font-bold text-ink-900">{money([a.planned,a.spent,a.due][i])}</bdi></div>)}</div>;
 const payment=(i:ExpenseItem)=><button type="button" key={i.id} disabled={!edit} className={row} onClick={()=>edit?.(i)}>
 <span className="min-w-0 break-words">{i.title}<small className="block text-ink-500">{i.vendor} · {i.dueDate?formatDate(i.dueDate):"بدون موعد"}</small></span>
 <span className="shrink-0 text-end"><bdi>{money(r.due(i)||r.spent(i))}</bdi><small className="block">{i.status==="paid"?"مدفوع":i.dueDate&&i.dueDate<r.day?"تجاوز الموعد":"مخطط"}{edit?" · تعديل":""}</small></span></button>;
 function download(){
  const lines=[bundle.event.name,r.day,"الميزانية "+money(r.totals.plannedWithContingency),"الفعلي "+money(r.totals.actualTotal),"المتبقي المخطط "+money(r.remaining),"التكلفة المتوقعة "+money(r.forecast),
  "المرحلة | الإنجاز | البداية | النهاية | المخطط | الفعلي | المتبقي للدفع",
  ...r.timeline.map(p=>[p.title,p.progress+"٪",p.startDate||"—",p.endDate||"—",money(p.planned),money(p.spent),money(p.due)].join(" | ")),
  ...(r.unassigned?[["بدون مرحلة",money(r.unassigned.planned),money(r.unassigned.spent),money(r.unassigned.due)].join(" | ")]:[]),
  "مهام متأخرة",...r.lateTasks.map(t=>t.title+" · "+t.dueDate),"بانتظار الاعتماد",...r.review.map(t=>t.title),
  "الجهات والدفعات",...r.vendors.flatMap(v=>[v.name||"بدون جهة",...v.items.map(i=>[i.title,i.dueDate||"—","الفعلي "+money(r.spent(i)),"المتبقي "+money(r.due(i))].join(" | "))])];
  const url=URL.createObjectURL(new Blob(["\uFEFF"+lines.join("\n")],{type:"text/plain;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="تقرير المشروع "+r.day+".txt";a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
 }
 return <section className="min-w-0 rounded-3xl border border-sand-200 bg-white p-3 text-sm text-ink-900">
 <div className="mb-3 space-y-2">
 <h2 className="flex items-center gap-2 text-base font-bold"><span className="grid size-8 place-items-center rounded-xl bg-teal-50 text-teal-800"><Icon name="chart" size={17}/></span>متابعة المشروع</h2>
 <div className="flex flex-wrap gap-2"><ProjectPrint bundle={bundle} r={r}/><button className="press inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-teal-50 px-3 text-xs font-bold text-teal-900" onClick={download}><Icon name="clipboard" size={15}/>ملف نصي</button></div></div>
 <div className="relative grid grid-cols-4 rounded-2xl bg-sand-100 p-1 text-xs">
 <span aria-hidden="true" className="absolute inset-y-1 rounded-xl bg-teal-800 shadow-sm transition-[inset-inline-start] duration-300 ease-[var(--ease-out)]" style={{insetInlineStart:`calc(${tab*25}% + 4px)`,width:"calc(25% - 8px)"}}/>
 {tabs.map((t,i)=><button key={t} aria-pressed={tab===i} onClick={()=>setTab(i)} className={"press relative z-10 flex flex-col items-center gap-1 rounded-xl py-2.5 font-bold transition-colors duration-300 "+(tab===i?"text-white":"text-ink-700")}><Icon name={tabIcons[i]} size={17}/>{t}</button>)}</div>
 <div key={tab} className="tab-fade">
 {tab===0&&<>
 <div className="my-3 grid grid-cols-2 gap-2">{([["التكلفة المتوقعة",r.forecast,"chart"],["متبقي الدفعات",r.remaining,"coins"]] as const).map(([title,n,ic],i)=><div key={title} className="rise rounded-2xl bg-teal-50 p-3" style={{["--d" as string]:i*70+"ms"}}><span className="flex items-center gap-1.5 text-xs text-ink-700"><Icon name={ic} size={14}/>{title}</span><bdi className="mt-1 block text-base font-bold">{money(Number(n))}</bdi></div>)}</div>
 <p className="text-xs text-ink-500">التوقع يجمع الفعلي والمتبقي من البنود المفتوحة. البنود المخططة تقديرية.</p>
 {r.gap>0&&<p className="n-down mt-2">تجاوز متوقع للميزانية بمقدار {money(r.gap)}</p>}
 {!!r.latePayments.length&&<button className={row} onClick={()=>setTab(2)}>دفعات تجاوزت موعدها ({r.latePayments.length})<bdi className="n-down">{money(r.lateAmount)}</bdi></button>}
 {r.timeline.some(p=>p.late)&&<button className={row} onClick={()=>setTab(1)}>مراحل تجاوزت موعدها <b>{r.timeline.filter(p=>p.late).length}</b></button>}
 {[...r.lateTasks,...r.review].map(t=><button className={row} key={t.id} onClick={()=>openTask(t.id)}><span className="min-w-0 break-words">{t.title}</span><small className="shrink-0">{t.status==="review"?"بانتظار الاعتماد":"متأخرة · "+formatDate(t.dueDate)}</small></button>)}
 <details className="mt-3 rounded-2xl bg-sand-100 p-3">
 <summary className="cursor-pointer font-bold">مساعد المشروع</summary>
 <div className="my-2 flex flex-wrap gap-1">{["بماذا أبدأ؟","وين التجاوز؟","متى أدفع؟"].map((q,i)=><button key={q} className={question===i?"rounded-xl bg-teal-800 p-2 text-xs text-white":link} aria-pressed={question===i} onClick={()=>setQuestion(i)}>{q}</button>)}</div>
 <p aria-live="polite">{advice[question]}</p>{edit&&<><button className="py-2 font-bold text-teal-800" onClick={()=>setSeed(advice[question])}>مراجعة وحفظ الاقتراح</button><Analysis keep={setSeed} bundle={bundle} r={r} topic={question}/></>}</details>
 {edit&&<div className="mt-3"><ProjectRecords updateItems={updateItems} editItem={edit} bundle={bundle} add={add} seed={seed} clear={()=>setSeed("")}/></div>}</>}
 {tab===1&&<>
 {dates?<div className="my-3 rounded-2xl bg-sand-100 p-3">
 <strong>الجدول الزمني</strong>
 <div className="my-2 flex justify-between text-xs"><bdi>{formatDate(dates.start)}</bdi><bdi>{formatDate(dates.end)}</bdi></div>
 {dates.rows.map(p=><button className="block w-full py-1 text-start text-xs" key={p.id} onClick={()=>openPhase(p.id)}>
 {p.title} · {p.progress}٪ {p.late?"· متأخرة":""}
 <span className="relative my-1 block h-3 overflow-hidden rounded-full bg-white">
 <span style={{right:p.offset+"%",width:p.width+"%"}} className="absolute inset-y-0 min-w-px overflow-hidden rounded-full bg-teal-100"><span style={{width:p.progress+"%"}} className="block h-full bg-teal-700"/></span>
 {dates.marker!==null&&<span className="absolute inset-y-0 w-0.5 bg-orange-600" style={{right:dates.marker+"%"}}/>}</span></button>)}
 <p className="text-xs">الفاتح مدة المرحلة والداكن نسبة الإنجاز{dates.marker!==null?" والخط البرتقالي يمثل اليوم":""}.</p>
 {dates.rows.length<r.timeline.length&&<p>توجد مراحل تحتاج لتاريخ بداية ونهاية صحيحين.</p>}</div>:<p className="pt-3">حدّد بداية ونهاية مرحلة لعرض الجدول الزمني.</p>}
 {!r.timeline.length&&<p className="py-4">أضف مرحلة من قسم المراحل أدناه.</p>}
 {r.timeline.map(p=><button key={p.id} className="block w-full border-b border-sand-100 py-4 text-start" onClick={()=>openPhase(p.id)}>
 <span className="flex justify-between gap-2 font-bold"><span>{p.title}</span><b>{p.progress}٪</b></span>
 <span className="text-xs">{p.startDate?formatDate(p.startDate):"بداية غير محددة"} — {p.endDate?formatDate(p.endDate):"نهاية غير محددة"} {p.late?" · متأخرة":""}</span>
 <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-sand-100"><span className="block h-full bg-teal-700" style={{width:p.progress+"%"}}/></span>
 {breakdown(p)}{p.spent>p.planned&&<span className="n-down text-xs">فوق المخطط بمقدار {money(p.spent-p.planned)}</span>}
 {p.budget?<span className={"block text-xs "+(Math.max(p.planned,p.spent)>p.budget?"n-down":"text-ink-500")}>ميزانية المرحلة {money(p.budget)}{Math.max(p.planned,p.spent)>p.budget?` · تجاوز بـ ${money(Math.max(p.planned,p.spent)-p.budget)}`:` · متاح ${money(p.budget-Math.max(p.planned,p.spent))}`}</span>:null}</button>)}
 {r.unassigned&&<div className="pt-3">بنود بدون مرحلة{breakdown(r.unassigned)}</div>}</>}
 {tab===2&&<div className="pt-3">{edit&&<button className={link} onClick={()=>edit()}>+ دفعة مجدولة</button>}
 {!r.payments.length&&<p className="py-4">لا توجد دفعات مفتوحة بمبلغ متبقٍ.</p>}{r.payments.map(payment)}</div>}
 {tab===3&&<div className="pt-3"><p className="text-xs text-ink-500">تُجمع البنود حسب اسم الجهة، والأسماء المتقاربة إملائيًا تُعدّ جهة واحدة. أضف المقاول كمشارك بدور «مقاول» ليظهر جواله هنا.</p>
 <VendorDirectory eventId={bundle.event.id} names={r.vendors.map(v=>v.name).filter(Boolean)} canEdit={!!edit} onNames={setFiles}/>
 {unscheduled.length>0&&<section aria-label="جهات غير مجدولة" className="border-b border-sand-100 py-3"><strong>جهات غير مجدولة ({unscheduled.length})</strong>
 <ul className="mt-1">{unscheduled.map(n=><li key={n} className="flex items-center justify-between gap-2 py-1.5"><span className="min-w-0 break-words">{n}<small className="block text-ink-500">ما لها دفعة مجدولة بعد</small></span>
 {edit&&<button type="button" aria-label={"جدولة دفعة لـ "+n} className="press grid size-11 shrink-0 place-items-center rounded-xl bg-teal-50 text-xl font-bold text-teal-800" onClick={()=>edit(undefined,n)}>+</button>}</li>)}</ul></section>}
 {!r.vendors.length&&<p className="py-3">تظهر الجهات بعد تسجيل أول بند.</p>}
 {r.vendors.map(v=><details key={v.name} className="border-b border-sand-100 py-3"><summary className="cursor-pointer font-bold">{v.name||"بدون جهة"} ({v.items.length}){breakdown(v)}</summary>
 {(()=>{const c=bundle.participants.find(p=>p.projectRole==="contractor"&&p.phoneNormalized&&vendorKey(p.displayName)===vendorKey(v.name));return c?<p className="flex flex-wrap gap-2 py-2 text-sm"><a className={link} href={"tel:"+c.phoneNormalized} dir="ltr">{c.phoneNormalized}</a><a className={link} href={"https://wa.me/"+c.phoneNormalized!.replace(/\D/g,"")} target="_blank" rel="noopener noreferrer">واتساب</a></p>:null})()}
 {v.items.map(payment)}{edit&&v.name&&<button className={link} onClick={()=>edit(undefined,v.name)}>+ جدولة دفعة</button>}</details>)}</div>}
 </div>
 </section>
}

