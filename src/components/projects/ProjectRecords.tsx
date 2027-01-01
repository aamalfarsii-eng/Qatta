"use client";
import {Icon} from "../Icon";
import { ask } from "@/lib/dialog";
import { acceptanceLink, withPayment } from "@/lib/acceptance";
import {contractTotals,withChanges} from "@/lib/contract";
import {CHANGE_STATES,changeNeedsOwner,changeState,changesOf,contractOf,isChange,readChange,writeChange} from "@/lib/changeOrders";
import {vendorKey} from "@/lib/projectReport";
import {isInvoiceRow} from "@/lib/projectInvoices";
import {money,itemPlannedBase,itemActualBase} from "@/lib/accounting";
import {ContractPanel} from "./ContractPanel";
import type {ExpenseItem} from "@/types/budget";
import {QUOTE_PREFIX,chooseQuote,isQuote,quoteGroups,quoteNotes,quoteNumber,rawQuoteNotes,withQuoteNotes,writeQuote} from "@/lib/quotes";
import {QuoteCompare} from "./QuoteCompare";
import {AmountInput} from "../ui";
import {ProjectAttachment} from "./ProjectAttachment";
import {useState,useEffect} from "react";
import {getSupabase} from "@/lib/supabase";
import {uuid} from "@/lib/ids";
import {today} from "@/lib/project";
import {formatMoney,formatDate} from "@/lib/format";
import type {EventBundle} from "@/types/budget";
import { dateLocale, t } from "@/lib/i18n";

type Kind="contract"|"plan"|"proof";
type Entry={contractor?:string|null;id:string;kind:Kind;title:string;body:string;amount:number|null;warranty:string|null;phase:string|null;attachment:string|null;updated_at:string};
type Log={id:string;actor_name:string|null;source:string;label:string;action:string;created_at:string};
const names:Record<string,string>={contract:"عقد",plan:"توصية",proof:"توثيق",project_tasks:"مهمة",expense_items:"مصروف"};
const actions:Record<string,string>={INSERT:"أضاف",UPDATE:"عدّل",DELETE:"حذف"};
const btn="rounded-xl bg-teal-50 px-3 py-2 text-sm font-bold text-teal-900";
const field="w-full min-w-0 rounded-xl border border-sand-200 bg-surface p-2 text-base";
export type SaveTask=(title:string,notes:string,phaseId:string|null)=>Promise<boolean>;
export function ProjectRecords({updateItems,editItem,bundle,seed,clear,add}:{updateItems:(items:ExpenseItem[])=>void;editItem:(item:ExpenseItem)=>void;bundle:EventBundle;seed:string;clear:()=>void;add:SaveTask}){
 const db=getSupabase(),event_id=bundle.event.id;
 const [tab,setTab]=useState<Kind|"history">("contract");
 const [records,setRecords]=useState<Entry[]>([]),[logs,setLogs]=useState<Log[]>([]);
 const [draft,setDraft]=useState<Entry|null>(null),[file,setFile]=useState<File|null>(null);
 const [msg,say]=useState(""),[busy,setBusy]=useState(false),[refresh,reload]=useState(0);
 const [isOwner,setOwner]=useState(false);
 useEffect(()=>{let live=true;void db?.auth.getUser().then(({data})=>{if(live)setOwner(!!data.user&&data.user.id===bundle.event.ownerId)}).catch(()=>{});return ()=>{live=false}},[db,bundle.event.ownerId]);
 const [open,show]=useState(false),[ready,setReady]=useState(false);
 function fresh(kind:Kind,body=""):Entry{return {kind,id:uuid(),title:"",body,amount:null,warranty:null,phase:null,attachment:null,updated_at:""}}
 useEffect(()=>{if(seed)void (async()=>{if(draft&&!(await ask("استبدال المسودة الحالية بالتوصية؟"))){clear();return}show(true);search("");choose("");setTab("plan");setDraft(fresh("plan",seed));setFile(null);say("");clear();requestAnimationFrame(()=>document.getElementById("project-files")?.scrollIntoView({block:"start"}))})()},[seed]);
 useEffect(()=>{
  if(!open||!db)return;
  let live=true;setReady(false);
  async function load(){
   const q=tab==="history"?db!.from("project_history").select("*").eq("event_id",event_id).order("created_at",{ascending:false}).limit(100):db!.from("project_records").select("*").eq("event_id",event_id).in("kind",tab==="contract"||tab==="proof"?["contract","proof"]:[tab]).order("updated_at",{ascending:false});
   const {data,error}=await q;
   if(!live)return;
   if(error){say("تعذر تحميل السجل. أعد المحاولة.");return}
   if(tab==="history")setLogs(data as Log[]);else setRecords((data as Entry[]).filter(r=>!isInvoiceRow(r)));
   setReady(true);
  }
  void load().catch(()=>{if(live)say("تعذر الاتصال")});
  return ()=>{live=false};
 },[event_id,tab,refresh,open,db]);
 async function save(){
  if(!draft||busy||!db)return;
  if(!isOwner&&changeNeedsOwner(draft,records.find(r=>r.id===draft.id)??null)){say("اعتماد أمر التغيير لمالك المشروع. اختر «بانتظار الموافقة» ثم احفظ.");return}
  setBusy(true);say("");
  try{
   let attachment=draft.attachment;
   if(file){
    const ext=({"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png","image/webp":"webp"} as Record<string,string>)[file.type];
    if(!ext||file.size>10485760){say("اختر صورة أو PDF بحد أقصى 10 ميجابايت.");return}
    attachment=event_id+"/"+uuid()+"."+ext;
    const up=await db.storage.from("project-docs").upload(attachment,file);
    if(up.error){say("لم يُرفع الملف. تحقق من الاتصال والصلاحيات.");return}
    setDraft({...draft,attachment});setFile(null);
   }
   if(attachment&&!draft.updated_at)say("رُفع المرفق. جارٍ حفظ السجل…");
   const {updated_at,...fields}=draft;
   const row={...fields,event_id,title:draft.title.trim(),attachment};
   const table=db.from("project_records");
   const op=updated_at?table.update(row).eq("id",draft.id).eq("updated_at",updated_at):table.insert(row);
   const {data,error}=await op.select("id").maybeSingle();
   if(error||!data){say(attachment&&!draft.updated_at?"المرفق مرفوع ولم يتأكد حفظ السجل. تحقق من السجل قبل إعادة الحفظ.":"تعذّر الحفظ. راجع الصلاحيات أو حدّث السجل للتحقق من تعديل آخر.");return}
   search("");choose("");setDraft(null);reload(n=>n+1);say("تم الحفظ في المشروع");
  }catch{say("تعذّر الاتصال. لم يتم تأكيد الحفظ.")}finally{setBusy(false)}
 }
 const patch=(x:Partial<Entry>)=>setDraft(d=>d?{...d,...x}:null);
 const [query,search]=useState(""),[filter,choose]=useState("");
 const day=today(),soon=new Date(Date.parse(day)+30*86400000).toISOString().slice(0,10);
 const status=(w:string|null)=>!w?"":w<day?"منتهٍ":w===day?"ينتهي اليوم":w<=soon?"ينتهي خلال 30 يومًا":"ساري";
 const norm=(s:string)=>s.toLowerCase().replace(/[أإآ]/g,"ا").replace(/[ً-ٟـ]/g,"").trim();
 const [supplier,selectSupplier]=useState("");
 const suppliers=new Map<string,Entry[]>();
 for(const r of records){
  const name=r.contractor?.trim();
  if(r.kind==="contract"&&name)suppliers.set(name,[...(suppliers.get(name)??[]),r]);
 }
 const selected=tab==="contract"&&suppliers.has(supplier)?supplier:"";
 const cur=bundle.event.baseCurrency;
 const fmt=(n:number)=>formatMoney(n,cur);
 const sum=money(cur).sum;
 const quote=QUOTE_PREFIX,quoting=!!draft&&isQuote(draft);
 // اختيار عرض: يُعلَّم مختارًا والبقية غير مختارة، ولا يُكتب فوق عرض عدّله غيري بعد فتحه
 async function pickQuote(offers:Entry[],winner:string|null){
  if(!db||busy)return;
  setBusy(true);say("");
  try{
   for(const {offer,body} of chooseQuote(offers,winner)){
    const {data,error}=await db.from("project_records").update({body}).eq("id",offer.id).eq("updated_at",offer.updated_at).select("id").maybeSingle();
    if(error||!data){say("تغيّر أحد العروض أو تعذّر الحفظ. راجع العروض ثم أعد الاختيار.");return}
   }
   say(winner?"حُفظ اختيارك. جهّز مسودة العقد من العرض المختار.":"رجعت العروض للمقارنة.");
  }catch{say("تعذّر الاتصال. لم يتم تأكيد الحفظ.")}finally{setBusy(false);reload(n=>n+1)}
 }
 const groups=quoteGroups(records);
 // أمر تغيير لمقاول له أكثر من عقد ولم يُحدد عقده: نعرضه بدل ما يضيع أو يُحسب على كل عقوده
 const link=draft && draft.kind==="proof" && !isQuote(draft) && !isChange(draft) ? acceptanceLink(draft.body) : null;
 const loose=records.filter(r=>isChange(r)&&!!r.amount&&changeState(r.body)!=="مرفوض"&&!contractOf(r,records));
 const list=records.filter(r=>(!selected||r.contractor?.trim()===selected)&&r.kind===tab&&(query||!isQuote(r)||r.amount==null)&&norm([r.title,r.contractor,r.body,bundle.event.phases?.find(p=>p.id===r.phase)?.title].join(" ")).includes(norm(query))&&
  (tab!=="contract"||!filter||(filter==="expired"?!!r.warranty&&r.warranty<day:!!r.warranty&&r.warranty>=day&&r.warranty<=soon)));
 return <details id="project-files" className="scroll-mt-24 rounded-2xl border border-sand-200 bg-surface p-3 text-sm" open={open} onToggle={e=>show(e.currentTarget.open)}>
 <summary className="list-none cursor-pointer py-1 [&::-webkit-details-marker]:hidden"><span className="flex items-center gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-teal-50 text-teal-800"><Icon name="archive" size={19}/></span><span className="min-w-0 flex-1"><b className="block">ملف المشروع</b><span className="block text-xs text-ink-500">العقود والتوثيق والتوصيات والسجل</span></span><span className="summary-chev text-ink-500" aria-hidden="true"/></span></summary>
 {!db?<p>يتطلب ملف المشروع تسجيل الدخول السحابي.</p>:<>
 <div className="my-2 flex flex-wrap gap-1">{(["contract","proof","plan","history"] as const).map((k,i)=><button key={k} disabled={busy} aria-pressed={tab===k} className={tab===k?"rounded-xl bg-teal-800 p-2 text-white":btn} onClick={async ()=>{if(draft&&!(await ask("ترك التعديلات غير المحفوظة؟")))return;setDraft(null);setFile(null);search("");choose("");selectSupplier("");setTab(k);say("");reload(n=>n+1)}}>{["العقود","التوثيق","التوصيات","السجل"][i]}</button>)}</div>
 <p role="status">{msg}</p>
 {tab==="history"?<><p>آخر 100 عملية على المهام والمصاريف وملف المشروع منذ تفعيل السجل</p>
 {ready&&logs.map(l=><p key={l.id} className="border-b border-sand-100 py-2">{l.actor_name||"غير محدد"} · {actions[l.action]} {names[l.source]} · {l.label}<small className="block">{new Date(l.created_at).toLocaleString(dateLocale())}</small></p>)}
 {ready&&!logs.length&&<p>لا توجد عمليات بعد.</p>}</>:<>
 {tab==="contract"&&<p className="my-2">احفظ العقد ثم وزّع قيمته على المراحل أو اربط دفعات مسجّلة. تدخل البنود الموزّعة فقط في الميزانية.</p>}
 {ready&&!draft&&tab==="contract"&&suppliers.size>0&&<section className="my-3 space-y-2">
 <label className="block font-bold">كشف المقاول أو المورد
 <select className={field} value={selected} onChange={e=>{selectSupplier(e.target.value);search("");choose("")}}>
 <option value="">كل الجهات ({suppliers.size})</option>
 {[...suppliers.keys()].sort((a,b)=>a.localeCompare(b,"ar")).map(n=><option key={n}>{n}</option>)}
 </select></label>
 {(selected?[selected]:[...suppliers.keys()]).map(n=>{
  const contracts=suppliers.get(n)!.map(c=>({...c,...withChanges(c,changesOf(c,records).approved)}));
  const totals=contracts.map(c=>contractTotals(bundle,c));
  const paid=sum(totals.map(t=>t.paid));
  const value=contracts.every(c=>c.amount!=null)?sum(contracts.map(c=>c.amount!)):null;
  const payments=totals.flatMap(t=>t.items);
  const overdue=payments.filter(i=>i.dueDate&&i.dueDate<day&&i.status!=="paid"&&itemPlannedBase(i,cur)>(itemActualBase(i,cur)??0));
  const warranties=contracts.filter(c=>c.warranty&&c.warranty>=day&&c.warranty<=soon);
  const balance=value===null?null:sum([value,-paid]);
  return <article key={n} className="rounded-xl bg-teal-50 p-3 break-words">
   <button className="w-full text-start font-bold text-teal-900" onClick={()=>{selectSupplier(selected?"":n);search("");choose("")}}>{n} · <span>العقود</span> {contracts.length} · {selected?"عرض الكل":"كشف الحساب"}</button>
   <p>قيمة العقود {value===null?"غير مكتملة":fmt(value)} · المدفوع {fmt(paid)}</p>
   {balance!==null&&<p>{balance<0?"زيادة مدفوعة ":"المتبقي "}{fmt(Math.abs(balance))}</p>}
   {overdue.length>0&&<p className="font-bold text-red-800">دفعات متأخرة ({overdue.length}) · {fmt(sum(overdue.map(i=>itemPlannedBase(i,cur)-(itemActualBase(i,cur)??0))))}</p>}
   {warranties.length>0&&<p>ضمانات تنتهي خلال 30 يومًا · {warranties.length}</p>}
   {selected&&<><small>الملخص يشمل كل عقود الجهة بصرف النظر عن فلاتر القائمة.</small>
   {overdue.map(i=><button className="block w-full border-t py-2 text-start" key={i.id} onClick={()=>editItem(i)}>{bundle.event.phases?.find(p=>p.id===i.phaseId)?.title||"بدون مرحلة"} · {i.title} · {formatDate(i.dueDate)} · مراجعة الدفعة</button>)}
   {warranties.map(c=><p key={c.id}>{c.title} · نهاية الضمان {formatDate(c.warranty)}</p>)}</>}
  </article>
 })}
 </section>}
 {ready&&!draft&&tab==="contract"&&loose.length>0&&<div className="my-3 rounded-xl border border-saffron-500 p-3 text-xs"><b className="block">أوامر تغيير غير مرتبطة بعقد ({loose.length})</b>
 {loose.map(r=><p key={r.id}>{r.title} · {r.contractor||"بدون جهة"} · <bdi>{fmt(r.amount!)}</bdi></p>)}
 <p className="mt-1">افتحها من قسم التوثيق وحدّد العقد المرتبط.</p></div>}
 {!draft&&<div className="my-3 space-y-2">
 <input type="search" className={field} aria-label="بحث في القسم" placeholder="ابحث بالعنوان أو التفاصيل أو المرحلة" value={query} onChange={e=>search(e.target.value)}/>
 {tab==="contract"&&<select className={field} aria-label="تصفية الضمان" value={filter} onChange={e=>choose(e.target.value)}><option value="">كل العقود</option><option value="soon">ضمان ينتهي خلال 30 يومًا</option><option value="expired">ضمان منتهٍ</option></select>}
 </div>}
 {tab==="proof"&&!draft&&<>
 <div className="mb-3 flex flex-wrap gap-2">
 <button className={btn} onClick={()=>setDraft({...fresh("proof"),title:quote})}>+ عرض سعر</button>
 <button className={btn} onClick={()=>setDraft({...fresh("proof",t("الأعمال المستلمة —\nالملاحظات والعيوب —\nالمسؤول عن التصحيح —\nموعد المعالجة —\nنتيجة الفحص —")),title:"محضر استلام · "})}>+ محضر استلام</button>
 <button className={btn} onClick={()=>setDraft({...fresh("proof",t("سبب التغيير —\nالعقد المرتبط —\nأثر التغيير على الموعد —\nحالة الموافقة —")),title:"عمل إضافي · "})}>+ عمل إضافي</button>
 </div>
 {ready&&groups.map(g=><QuoteCompare key={g.key} work={g.work} phase={bundle.event.phases?.find(p=>p.id===g.phase)?.title||"بدون مرحلة"} offers={g.offers} currency={cur} busy={busy}
  file={o=>o.attachment&&<ProjectAttachment key={o.attachment} eventId={event_id} path={o.attachment} title={o.title}/>}
  onChoose={id=>void pickQuote(g.offers,id)}
  onEdit={o=>{setDraft(o);say("");document.getElementById("project-files")?.scrollIntoView()}}
  onContract={o=>{setTab("contract");selectSupplier("");search("");choose("");setFile(null);setDraft({...fresh("contract",[quoteNumber(o.body,"warranty")!=null&&t("الضمان")+": "+quoteNumber(o.body,"warranty")+" "+t("شهر"),quoteNumber(o.body,"days")!=null&&t("مدة التنفيذ")+": "+quoteNumber(o.body,"days")+" "+t("يوم"),quoteNotes(o.body)].filter(Boolean).join("\n")),title:g.work,phase:o.phase,contractor:o.contractor,amount:o.amount})}}/>)}
 </>}
 {!draft?<button className={btn} onClick={()=>{setDraft(fresh(tab));say("")}}>+ إضافة {names[tab]}</button>:
 <fieldset disabled={busy} className="min-w-0 space-y-3 py-3">
 {quoting?<><label className="block">اسم العمل<input className={field} list="quote-works" maxLength={150} placeholder="مثل: أعمال الكهرباء" value={draft.title.slice(quote.length)} onChange={e=>patch({title:quote+e.target.value})}/><datalist id="quote-works">{[...new Set(groups.map(g=>g.work))].map(w=><option key={w} value={w}/>)}</datalist></label>
 <p className="text-xs text-ink-500">اكتب نفس اسم العمل ونفس المرحلة لكل مقاول حتى تظهر عروضهم في مقارنة واحدة. تأكد أن نطاق العمل واحد وأن الأسعار شاملة.</p>
 <div className="grid grid-cols-3 gap-2">{([["days","المدة بالأيام"],["warranty","الضمان بالأشهر"],["advance","المقدّم %"]] as const).map(([f,label])=><label key={f} className="block text-xs font-semibold">{label}<AmountInput value={quoteNumber(draft.body,f)} nullable precision={0} disabled={busy} onCommit={v=>setDraft(d=>d&&{...d,body:writeQuote(d.body,f,v==null?null:f==="advance"?Math.min(100,Math.abs(v)):Math.abs(v))})}/></label>)}</div>
 <label className="block">ما يشمله العرض وملاحظاتك<textarea rows={4} className={field} maxLength={7000} value={rawQuoteNotes(draft.body)} onChange={e=>patch({body:withQuoteNotes(draft.body,e.target.value)})}/></label></>:<>
 <label className="block">العنوان<input className={field} maxLength={180} value={draft.title} onChange={e=>patch({title:e.target.value})}/></label>
 {link && <label className="block">ربط التوثيق بدفعة
   <select className={field} value={link.id} onChange={e=>{
     const body=withPayment(link.notes,e.target.value);
     if(body.length>8000)return say(t("اختصر التفاصيل قبل ربط الدفعة"));
     patch({body});
   }}>
     <option value="">بدون ربط</option>
     {link.id&&!bundle.items.some(i=>i.id===link.id)&&<option value={link.id}>دفعة لم تعد موجودة</option>}
     {bundle.items.map(i=><option key={i.id} value={i.id}>{i.title} · {fmt(itemActualBase(i,cur)??itemPlannedBase(i,cur))}</option>)}
   </select>
 </label>}
 <label className="block">التفاصيل<textarea rows={4} className={field} maxLength={8000-(link?.id?withPayment("",link.id).length:0)} value={link?.notes??draft.body} onChange={e=>patch({body:withPayment(e.target.value,link?.id??"")})}/></label>
 </>}
 <label className="block">المرحلة<select className={field} value={draft.phase||""} onChange={e=>patch({phase:e.target.value||null})}><option value="">بدون مرحلة</option>{bundle.event.phases?.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
 {(tab==="contract"||tab==="proof")&&<><label className="block">المقاول أو المورد<input className={field} list="contractors-list" placeholder="الاسم فقط، لا يلزم حساب" maxLength={160} value={draft.contractor??""} onChange={e=>patch({contractor:e.target.value})}/><datalist id="contractors-list">{Array.from(new Set([...records.map(r=>r.contractor),...bundle.participants.filter(p=>p.projectRole==="contractor").map(p=>p.displayName)].filter(Boolean))).map(n=><option key={n} value={n!}/>)}</datalist></label><label className="block">{tab==="contract"?"قيمة العقد":isChange(draft)?"قيمة العمل الإضافي":quoting?"قيمة العرض":"المبلغ للتوثيق فقط"} ({bundle.event.baseCurrency})<input className={field} type="number" min="0" step="any" value={draft.amount??""} onChange={e=>patch({amount:e.target.value?Number(e.target.value):null})}/></label>
 {!quoting&&<label className="block">انتهاء الضمان<input className={field} type="date" value={draft.warranty||""} onChange={e=>patch({warranty:e.target.value||null})}/></label>}</>}
 {isChange(draft)&&<>
 <label className="block">العقد المرتبط<select className={field} value={readChange(draft.body,"contract")} onChange={e=>patch({body:writeChange(draft.body,"contract",e.target.value)})}><option value="">تلقائي، إذا كان للمقاول عقد واحد</option>{records.filter(r=>r.kind==="contract"&&(!draft.contractor?.trim()||vendorKey(r.contractor)===vendorKey(draft.contractor))).map(r=><option key={r.id} value={r.title.trim()}>{r.title}</option>)}</select></label>
 <label className="block">حالة الموافقة<select className={field} value={changeState(draft.body)} onChange={e=>patch({body:writeChange(draft.body,"state",e.target.value)})}>{CHANGE_STATES.filter(s=>isOwner||s!=="معتمد"||changeState(draft.body)===s).map(s=><option key={s} value={s}>{s}</option>)}</select></label>
 <p className="text-xs text-ink-500">المعتمد وحده يرفع قيمة العقد، ويعتمده مالك المشروع.</p></>}
 {draft.attachment&&<p>المرفق محفوظ في التخزين. لا حاجة لإعادة رفعه.</p>}
 {!draft.attachment&&<label className="block">صورة أو PDF حتى 10 ميجابايت<input className={field} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>}
 <button className={btn} disabled={quoting&&(!draft.contractor?.trim()||!draft.title.slice(quote.length).trim()||draft.amount==null)||!draft.title.trim()||(draft.amount??0)<0} onClick={()=>void save()}>{busy?"جارٍ الحفظ…":"حفظ"}</button>
 <button className="p-2" onClick={()=>{setDraft(null);setFile(null)}}>إلغاء</button>
 </fieldset>}
 {ready&&!list.length&&!draft&&!(tab==="proof"&&!query&&groups.length)&&<p className="py-2">{query||filter?"لا توجد نتائج مطابقة.":"لا توجد سجلات في هذا القسم."}</p>}
 {ready&&list.map(x=><div key={x.id} className="space-y-2 break-words border-t border-sand-200 py-3">
 <b>{x.title}</b> {bundle.event.phases?.find(p=>p.id===x.phase)?.title}
 {x.kind==="contract"&&<ContractPanel b={bundle} contract={x} update={updateItems} edit={editItem} changes={changesOf(x,records).approved} pending={changesOf(x,records).pending}/>}
 {x.kind!=="contract"&&x.amount!=null&&<p>{formatMoney(x.amount,bundle.event.baseCurrency)}</p>}
 {x.warranty&&<p>الضمان · {formatDate(x.warranty)} · <span>{status(x.warranty)}</span></p>}
 <p className="whitespace-pre-wrap">{isQuote(x)?quoteNotes(x.body):x.kind==="proof"?acceptanceLink(x.body).notes:x.body}</p>
 {x.kind==="proof" && acceptanceLink(x.body).id && (() => {
    const payment=bundle.items.find(i=>i.id===acceptanceLink(x.body).id);
    return payment ? <button type="button" className={btn} onClick={()=>editItem(payment)}><span>الدفعة المرتبطة</span> · <bdi>{payment.title}</bdi></button> : <p>دفعة لم تعد موجودة</p>;
 })()}
 <div className="flex flex-wrap gap-1">
 {x.attachment&&<ProjectAttachment key={x.attachment} eventId={event_id} path={x.attachment} title={x.title}/>}
 <button disabled={!!draft||busy} className={btn} onClick={()=>{setDraft(x);say("");document.getElementById("project-files")?.scrollIntoView()}}>تعديل</button>
 {tab==="plan"&&<button disabled={busy||!!draft||bundle.tasks?.some(t=>t.title===x.title&&t.notes===x.body)} className={btn} onClick={async()=>{if(!(await ask("ستظهر المهمة وتفاصيلها لمن يستطيع عرضها في الفريق. إضافة؟")))return;setBusy(true);try{if(await add(x.title,x.body,x.phase))say("أُضيفت المهمة")}finally{setBusy(false)}}}>تحويل إلى مهمة</button>}
 </div></div>)}</>}
 </>}</details>
}

