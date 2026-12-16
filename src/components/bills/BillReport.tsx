"use client";
import {minorUnits} from "@/lib/minorUnits";
import {useMemo,useState} from "react";
import {localDay,remaining,normalize,paperLabel,type Bill} from "@/lib/bills";
import {getSupabase} from "@/lib/supabase";
import {digitsFor} from "@/lib/receiptReview";
import {formatMoney} from "@/lib/format";
export default function BillReport({rows,open}:{rows:Bill[],open:(b:Bill)=>void}){
 const [month,pick]=useState(localDay().slice(0,7)),[query,ask]=useState("");
 const due=useMemo(()=>rows.flatMap(b=>b.products.map(p=>({p,b,n:remaining(p.until)}))).filter(x=>x.n!==null&&x.n>=0&&x.n<=30).sort((a,b)=>a.n!-b.n!),[rows]);
 const prev=month?localDay(new Date(Number(month.slice(0,4)),Number(month.slice(5))-2,1)).slice(0,7):"";
 const [answer,result]=useState<{term:string;month:string;intent:string}|null>(null);
 const [busy,lock]=useState(false),[notice,show]=useState("");
 async function submit(){
   if(!query.trim()||busy)return;
   if(/^(آخر فاتورة|أكبر فاتورة|عدد الفواتير)$/.test(query.trim())){
    result({term:"",month:"",intent:query.startsWith("آخر")?"latest":query.startsWith("أكبر")?"largest":"count"});show("نتيجة فورية من جهازك");return;
   }
   lock(true);show("");result(null);
   try{
     const token=(await getSupabase()?.auth.getSession())?.data.session?.access_token;
     if(!token)throw Error();
     const res=await fetch("/api/bill-question",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({query,month:localDay().slice(0,7)}),signal:AbortSignal.timeout(18000)});
     if(!res.ok)throw Error();
     result(await res.json());show("نتيجة المساعد");
   }catch{show("تعذّر الاتصال بالمساعد. هذه نتائج البحث المحلي.")}
   finally{lock(false)}
 }
 const warranty=answer?answer.intent==="warranty":/ضمان|ينتهي|تنتهي/.test(query);
 const term=normalize(answer?.term??query.replace(/آخر|اخر|أحدث|أكبر|اكبر|أعلى|عدد|متى|كم|صرفت|صرفنا|دفعت|اشتريت| في |على|علي |ضمان|ينتهي|تنتهي|فاتورة|فواتير|هذا الشهر|[؟?]/g," ")).replace(/^ال/,"");
 const period=answer?answer.month:query.trim()&&!query.includes("هذا الشهر")?"":month;
 const hits=rows.filter(b=>b.date.startsWith(period)&&(!term||[b.vendor,b.ref,b.receipt||"",paperLabel(b),...b.products.map(p=>p.name+" "+(p.printed||"")+" "+(p.sku||""))].some(x=>normalize(x).includes(term))));
 const sum=(bs:Bill[])=>{const scale=10**digitsFor(bs[0]?.currency||"SAR");return bs.reduce((a,b)=>a+minorUnits(Number(b.amount||0),scale),0)/scale};
 const intent=answer?.intent??(/آخر|اخر|أحدث/.test(query)?"latest":/أكبر|اكبر|أعلى/.test(query)?"largest":/عدد/.test(query)?"count":"sum");
 const latest=hits.slice().sort((a,b)=>b.date.localeCompare(a.date)||b.updated-a.updated)[0];
 return <>
 {due.length>0&&<details className="my-3"><summary>ينتهي خلال ٣٠ يومًا · {due.length} ضمان</summary>{due.map(({b,p,n},i)=><button key={i} className="bill-item" onClick={()=>open(b)}>{p.name} · {n? "بعد "+n+" يوم":"اليوم"} · {paperLabel(b)}</button>)}</details>}
 <details className="my-3"><summary>مساعد فواتيري · تقرير الشهر والضمانات</summary>
 <label>شهر الشراء<input type="month" value={month} onChange={e=>{if(e.target.value){pick(e.target.value);ask("");result(null);show("")}}}/></label>
 <form onSubmit={e=>{e.preventDefault();void submit()}}>
 <input type="search" enterKeyHint="search" disabled={busy} maxLength={300} aria-label="اسأل عن الفواتير" placeholder="كم دفعت في جرير؟ أو متى ينتهي ضمان الشاحن؟" value={query} onChange={e=>{ask(e.target.value);result(null);show("")}}/>
 <small>الأسئلة السريعة تُحسب على جهازك. الأسئلة الأخرى يُرسل نصها فقط إلى Claude عند الضغط على اسأل.</small>
 <div className="my-2 flex flex-wrap gap-2">{["آخر فاتورة","أكبر فاتورة","عدد الفواتير"].map((q,i)=><button key={q} disabled={busy} type="button" onClick={()=>{ask(q);result({term:"",month:"",intent:["latest","largest","count"][i]});show("نتيجة فورية من جهازك")}}>{q}</button>)}</div>
 <button type="submit" className="main w-full" disabled={busy||!query.trim()}>{busy?"جاري البحث…":"اسأل المساعد"}</button></form>
 <p role="status">{notice} · {period||"كل الأشهر"} · {hits.length} فاتورة</p>
 {!warranty&&<p>إجمالي الفواتير المطابقة بالكامل لكل عملة.</p>}
 {!hits.length&&<p>لا توجد نتائج مطابقة.</p>}
 {intent==="latest"&&latest&&<button className="bill-item" onClick={()=>open(latest)}>آخر فاتورة · {latest.vendor} · {latest.date} · {paperLabel(latest)}</button>}
 {intent==="count"&&<p>عدد الفواتير المطابقة · {hits.length}</p>}
 {!warranty&&intent!=="latest"&&intent!=="count"&&Array.from(new Set(hits.map(b=>b.currency))).map(c=>{
 const group=hits.filter(b=>b.currency===c),total=sum(group),last=rows.filter(b=>b.currency===c&&b.date.startsWith(prev));
 const top=group.reduce((a,b)=>Number(a.amount)>Number(b.amount)?a:b);
 const diff=total-sum(last);
 if(intent==="largest")return <button key={c} className="bill-item" onClick={()=>open(top)}>أكبر فاتورة · {top.vendor} · {formatMoney(Number(top.amount),c)}</button>;
 return <section key={c}><b>{formatMoney(total,c)} · {group.length} فاتورة</b>
 {group.some(b=>!b.amount)&&<p>هناك فواتير بلا مبلغ لم تدخل في المجموع.</p>}
 {period===month&&!term&&last.length>0&&<p>{diff===0?"مثل الشهر السابق":(diff>0?"زيادة ":"انخفاض ")+formatMoney(Math.abs(diff),c)+" عن الشهر السابق"}</p>}
 {total>0&&<button onClick={()=>open(top)}>أكبر فاتورة · {top.vendor} · {formatMoney(Number(top.amount),c)}</button>}
 {period===month&&!term&&last.length>0&&diff>0&&<p>للعودة لإجمالي الشهر السابق، راجع إمكانية تخفيض المشتريات القادمة بمقدار {formatMoney(diff,c)}.</p>}</section>
 })}
 {query&&intent!=="latest"&&intent!=="largest"&&hits.map(b=><button key={b.id} className="bill-item" onClick={()=>open(b)}>{b.vendor} · {paperLabel(b)} · {b.date}
 {warranty&&b.products.filter(p=>!term||[b.vendor,b.ref,b.receipt||"",paperLabel(b)].some(x=>normalize(x).includes(term))||normalize(p.name+" "+(p.printed||"")+" "+(p.sku||"")).includes(term)).map((p,i)=><span key={i}>{p.name} · {p.until||"غير محدد"}</span>)}</button>)}
 </details></>
}
