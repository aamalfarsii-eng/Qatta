"use client";
import {useMemo,useState} from "react";
import {localDay,remaining,normalize,paperLabel,type Bill} from "@/lib/bills";
import {formatMoney} from "@/lib/format";
export default function BillReport({rows,open}:{rows:Bill[],open:(b:Bill)=>void}){
 const [month,pick]=useState(localDay().slice(0,7)),[query,ask]=useState("");
 const due=useMemo(()=>rows.flatMap(b=>b.products.map(p=>({p,b,n:remaining(p.until)}))).filter(x=>x.n!==null&&x.n>=0&&x.n<=30).sort((a,b)=>a.n!-b.n!),[rows]);
 const prev=month?localDay(new Date(Number(month.slice(0,4)),Number(month.slice(5))-2,1)).slice(0,7):"";
 const warranty=/ضمان|ينتهي|تنتهي/.test(query);
 const term=normalize(query.replace(/متى|كم|صرفت|صرفنا|دفعت|اشتريت| في |على|علي |ضمان|ينتهي|تنتهي|فاتورة|فواتير|هذا الشهر|[؟?]/g," ")).replace(/^ال/,"");
 const hits=rows.filter(b=>(warranty||b.date.startsWith(month))&&(!term||normalize(b.vendor).includes(term)||b.products.some(p=>normalize(p.name+" "+(p.printed||"")+" "+(p.sku||"")).includes(term))));
 const sum=(bs:Bill[])=>bs.reduce((a,b)=>a+Number(b.amount||0),0);
 return <>
 {due.length>0&&<details className="my-3"><summary>ينتهي خلال ٣٠ يومًا · {due.length} ضمان</summary>{due.map(({b,p,n},i)=><button key={i} className="bill-item" onClick={()=>open(b)}>{p.name} · {n? "بعد "+n+" يوم":"اليوم"} · {paperLabel(b)}</button>)}</details>}
 <details className="my-3"><summary>مساعد فواتيري · تقرير الشهر والضمانات</summary>
 <label>شهر الشراء<input type="month" value={month} onChange={e=>{if(e.target.value)pick(e.target.value)}}/></label>
 <input type="search" aria-label="اسأل عن الفواتير" placeholder="كم دفعت في جرير؟ أو متى ينتهي ضمان الشاحن؟" value={query} onChange={e=>ask(e.target.value)}/>
 {warranty?<p>الضمانات من كل الأشهر</p>:<p>إجمالي الفواتير المطابقة في الأرشيف فقط، لكل عملة على حدة.</p>}
 {!hits.length&&<p>لا توجد نتائج مطابقة.</p>}
 {!warranty&&Array.from(new Set(hits.map(b=>b.currency))).map(c=>{
 const group=hits.filter(b=>b.currency===c),total=sum(group),last=rows.filter(b=>b.currency===c&&b.date.startsWith(prev));
 const top=group.reduce((a,b)=>Number(a.amount)>Number(b.amount)?a:b);
 const diff=total-sum(last);
 return <section key={c}><b>{formatMoney(total,c)} · {group.length} فاتورة</b>
 {group.some(b=>!b.amount)&&<p>هناك فواتير بلا مبلغ لم تدخل في المجموع.</p>}
 {!term&&last.length>0&&<p>{diff===0?"مثل الشهر السابق":(diff>0?"زيادة ":"انخفاض ")+formatMoney(Math.abs(diff),c)+" عن الشهر السابق"}</p>}
 {total>0&&<button onClick={()=>open(top)}>أكبر فاتورة · {top.vendor} · {formatMoney(Number(top.amount),c)}</button>}
 {!term&&last.length>0&&diff>0&&<p>للعودة لإجمالي الشهر السابق، راجع إمكانية تخفيض المشتريات القادمة بمقدار {formatMoney(diff,c)}.</p>}</section>
 })}
 {query&&hits.map(b=><button key={b.id} className="bill-item" onClick={()=>open(b)}>{b.vendor} · {paperLabel(b)} · {b.date}
 {warranty&&b.products.filter(p=>!term||normalize(b.vendor).includes(term)||normalize(p.name+" "+(p.printed||"")+" "+(p.sku||"")).includes(term)).map((p,i)=><span key={i}>{p.name} · {p.until||"غير محدد"}</span>)}</button>)}
 </details></>
}
