"use client";
import { billsCsv, billsPrintHtml } from "@/lib/billExport";
import { downloadText, printHtml } from "@/lib/tableExport";
import { billGroupsCsv, billGroupsPrintHtml, placeGroups } from "@/lib/billReport";
import { cx } from "@/components/ui";
import { Mascot } from "@/components/art/Mascot";
import { ask } from "@/lib/dialog";
import { t } from "@/lib/i18n";

import {IconChip} from "../Icon";
import BillReport from "./BillReport";
import BillViewer from "./BillViewer";
import {useAlertPrefs,WarrantyList} from "./WarrantyNotices";
import { useMemo, useEffect, useRef, useState } from "react";
import { SUPPORTED_CURRENCIES } from "@/types/budget";
import { toLatinDigits } from "@/lib/phone";
import { cloudAvailable,transferArchive } from "@/lib/billCloud";
import {productLabel} from "@/lib/productLabel";
import {useBackStep} from "@/lib/useBackStep";
import {afterBack} from "@/lib/backStack";
import {BarcodeScan} from "./BarcodeScan";
import {billPlaces,billsByMonth,personalBills,warrantyBills,type BillSection} from "@/lib/billSections";
import {formatMonth} from "@/lib/monthly";
import {formatMoney} from "@/lib/format";
import {cleanQty,qtyField,qtyOf,rescale,unitPrice} from "@/lib/quantity";
import { parseBill,unreadableLine } from "@/lib/billParse";
import { currencyDecimals, money as money$ } from "@/lib/accounting";
import { priceHistory } from "@/lib/priceHistory";
import { invoiceQuery, duplicateGroups, fileHash, sameFile, backup, restore, openArchive, commit, original, list, numberForBill, paperLabel, nextPaper, normalize, remaining, localDay, expiry, files, limit, type Bill, type Product } from "@/lib/bills";

function localize(p:Product):Product{
  if(p.printed)return p;
  const name=productLabel(p.name,p.sku);
  return name===p.name?p:{...p,name,printed:p.name};
}
/** يفتح جدول الفواتير للطباعة، ومنها «حفظ كـ PDF» */
function printBills(html:string){printHtml(html)}
const money=(amount:string,currency:string)=>amount+" "+(currency==="SAR"?t("ريال سعودي"):currency);
const blank=():Product=>({name:"",serial:"",until:""});
const fresh=(paper:string):Bill=>({paper,id:numberForBill(),vendor:"",ref:"",date:localDay(),amount:"",currency:"SAR",folder:"",notes:"",products:[blank()],filename:"",updated:0});
const download=(blob:Blob,name:string)=>{
  const a=document.createElement("a");
  a.download=name;a.href=URL.createObjectURL(blob);a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
};
function badge(until:string) {
  const n=remaining(until);
  return n===null?"غير محدد":n<0?"انتهى":n===0?"ينتهي اليوم":n===1?"ينتهي غدًا":"متبقي "+n+" يوم";
}
function reminder(b:Bill,p:Product,index:number) {
  const day=p.until.replaceAll("-","");
  const summary=("انتهاء ضمان "+p.name+" · "+paperLabel(b)).replace(/[\r\n,;\\]/g," ");
  const stamp=new Date().toISOString().replace(/[-:]/g,"").split(".")[0]+"Z";
  const data=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Hasba//Bills//AR","BEGIN:VEVENT","UID:"+b.id+"-"+index+"@gethisba.com","DTSTAMP:"+stamp,"DTSTART;VALUE=DATE:"+day,"SUMMARY:"+summary,"BEGIN:VALARM","TRIGGER:-P7D","ACTION:DISPLAY","DESCRIPTION:"+summary,"END:VALARM","END:VEVENT","END:VCALENDAR",""].join("\r\n");
  download(new Blob([data],{type:"text/calendar"}),paperLabel(b)+"-"+index+".ics");
}
function Preview({file,title}:{file:Blob;title:string}) {
  const [shown,show]=useState(false);
  return <><button type="button" onClick={()=>show(true)}>عرض الفاتورة</button>{shown&&<BillViewer file={file} title={title} onClose={()=>show(false)}/>}</>;
}
const NONE:Record<BillSection,string>={all:"لا توجد فواتير محفوظة هنا بعد.",personal:"كل فواتيرك مسجلة في مشاريع أو أحداث.",projects:"لا توجد فواتير مسجلة في مشاريعك.",events:"لا توجد فواتير مسجلة في أحداثك.",warranty:"لا يوجد ضمان مكتوب في فواتيرك. أضف تاريخه من تعديل الفاتورة."};
// قسم «الفواتير» داخل المشروع لا يظهر لمن لا يرى المشروع كاملًا
const hasBillsTab=(e:EventSummary)=>e.type==="project"&&!e.projectStats?.restricted;
const filters=["الكل","ضمان سارٍ","ينتهي خلال 30 يومًا","منتهي","غير محدد"];
import type {EventSummary} from "@/types/budget";

export default function Bills({owner,close,openEvent,events=[],current,initialFiles,long,seed,syncLabel,send}:{owner:string;close:()=>void;openEvent?:(id:string,bills?:boolean)=>void;events?:EventSummary[];current?:string;initialFiles?:File[];long?:boolean;seed?:Partial<Bill>;syncLabel?:string;send?:(id:string[],bill:Bill,file?:Blob,personal?:boolean)=>Promise<void>}) {
  const [targets,choose]=useState<string[]>(current&&!seed?[current]:[]);
  const [sent,setSent]=useState<{id:string;name:string}|null>(null);
  const [personal,archive]=useState(!current||!!seed);
  const [batch,queue]=useState<File[]>([]);
  // كل ملف فاتورة لحاله: نقرأ الأول ونخلي الباقي بالدور
  const [later,setLater]=useState<File[]>([]),[count,setCount]=useState(0),[asOne,setAsOne]=useState(false);
  useEffect(()=>{
    const v=window.visualViewport;
    const style=document.createElement("style");style.textContent=".bill-book:has(input[type=search]:focus){padding-bottom:70dvh!important}.bill-book input[type=search]{scroll-margin-top:1rem}.bill-book input[type=checkbox]{flex:none;accent-color:#126b69}";document.head.appendChild(style);
    const move=()=>{const el=document.activeElement;if(el instanceof HTMLInputElement&&el.type==="search"&&el.closest(".bill-book"))el.scrollIntoView({block:"start"})};
    v?.addEventListener("resize",move);return ()=>{v?.removeEventListener("resize",move);style.remove()}
  },[]);
  const started=useRef(false),auto=useRef(false);
  const [cloud,enable]=useState(false);
  useEffect(()=>{let off=false;cloudAvailable(owner).then(ok=>{if(!off)enable(ok)}).catch(()=>{});return ()=>{off=true}},[owner]);
  const [db,setDb]=useState<IDBDatabase>();
  const [paper,setPaper]=useState("001");
  const [rows,setRows]=useState<Bill[]>([]);
  const [draft,set]=useState<Bill|null>(null);
  const [file,setFile]=useState<Blob>();
  const [edit,setEdit]=useState(false);
  const [busy,work]=useState(false);
  const [msg,say]=useState("");
  const [tab,go]=useState<BillSection>("all");
  const [q,search]=useState(""),[filter,select]=useState(0);
  const [pass,password]=useState(""),[again,confirmPass]=useState("");
  const [text,paste]=useState("");
  const camera=useRef<HTMLInputElement>(null),upload=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    let off=false,connection:IDBDatabase|undefined;
    openArchive(owner).then(async d=>{if(off){d.close();return}connection=d;const data=await list(d);const next=await nextPaper(d);if(!off)setPaper(next);if(!off){setDb(d);setRows(data)}}).catch(()=>say("التخزين غير متاح. جرّب متصفحًا عاديًا يسمح بحفظ البيانات."));
    return ()=>{off=true;connection?.close()};
  },[owner]);
  useEffect(()=>{
    if(!edit)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
    window.addEventListener("beforeunload",warn);return ()=>window.removeEventListener("beforeunload",warn);
  },[edit]);
  const reset=(keep=false)=>{if(!keep){setLater([]);setCount(0)}queue([]);set(null);setEdit(false);setFile(undefined);paste("");say("");window.scrollTo(0,0)};
  // جاء من حدث بملف أو بند محدد: الرجوع يعيده لمكانه، لا لقائمة الفواتير
  const direct=!!current&&(!!initialFiles?.length||!!seed);
  const back=async ()=>{if(busy)return;if(edit&&!(await ask("الخروج دون حفظ التعديلات؟")))return;if(draft&&!direct)reset();else close()};
  useBackStep(back);
  const change=(fields:Partial<Bill>)=>set(old=>old?{...old,...fields}:null);
  const product=(i:number,fields:Partial<Product>)=>draft&&change({products:draft.products.map((p,k)=>i===k?{...p,...fields}:p)});
  async function run(fn:()=>Promise<void>,error="تعذّر إتمام العملية. تحقّق من مساحة التخزين.") {
    if(busy)return;
    work(true);say("");
    try{await fn()}catch(e){
      if(e instanceof Error&&e.message==="bill-conflict"){
        say("تغيّرت الفاتورة منذ فتحها. لم نحفظ فوق التحديث. انسخ تعديلاتك ثم افتح الفاتورة من جديد.");
        if(db)void list(db).then(setRows).catch(()=>{});
      }else say(error)
    }finally{work(false)}
  }
  useEffect(()=>{
    if(!db)return;
    const reload=(e:Event)=>{if((e as CustomEvent).detail===owner){void list(db).then(setRows);void nextPaper(db).then(setPaper)}};
    window.addEventListener("bills-reload",reload);
    return ()=>window.removeEventListener("bills-reload",reload);
  },[db,owner]);
  useEffect(()=>{
    if(!db||started.current)return;
    started.current=true;
    if(seed){set({...fresh(paper),...seed});setEdit(true)}
    if(initialFiles?.length)pick(initialFiles,true,long);
  },[db]);
  useEffect(()=>{if(auto.current&&file&&draft&&!busy){auto.current=false;read()}},[file,draft,busy]);
  // فواتير جديدة: كل ملف فاتورة لحالها، إلا لو اخترت إنها صفحات لفاتورة وحدة طويلة
  function pick(group:File[],start=false,pages=false){
    if(!group.length)return;
    if(group.length>10)return say("الحد 10 فواتير في المرة.");
    if(pages&&group.length>1){
      if(group.length>5||group.some(f=>!f.type.startsWith("image/")))return say("الفاتورة الطويلة حتى 5 صور.");
      setLater([]);setCount(0);
      void run(async()=>{const f=await (await import("@/lib/unifiedReader")).combine(group);auto.current=start;attach(f,true)},"تعذّر دمج الصور.");
      return;
    }
    auto.current=start;attach(group[0],true);setLater(group.slice(1));setCount(group.length);
  }
  // تغيير مرفق الفاتورة المفتوحة
  function replace(group:File[]){
    if(!group.length)return;
    if(group.length>5||group.length>1&&group.some(f=>!f.type.startsWith("image/")))return say("اختر حتى 5 صور أو ملف PDF واحدًا.");
    if(group.length===1){attach(group[0]);return}
    void run(async()=>{const f=await (await import("@/lib/unifiedReader")).combine(group);attach(f)},"اختر ملف PDF واحدًا أو حتى خمس صور");
  }
  function next(){
    if(!later.length)return close();
    const [f,...rest]=later;
    auto.current=true;attach(f,true);setLater(rest);
  }
  async function syncCloud(mode:"sync"|"remove"){
    if(!db)return;
    if(mode==="sync"&&(pass.length<10||pass!==again))return say("اكتب كلمة مرور النسخة وأكّدها، 10 أحرف على الأقل.");
    if(!(await ask(mode==="remove"?"حذف النسخة اليدوية القديمة؟ ستبقى الفواتير المحفوظة هنا.":"استعادة الفواتير الناقصة من النسخة القديمة؟ قد تعود الفواتير المحذوفة.")))return;
    void run(async()=>{
      try{say(await transferArchive(owner,db,mode,pass))}
      finally{setRows(await list(db));setPaper(await nextPaper(db));password("");confirmPass("")}
    },"لم تكتمل المزامنة. تأكد من الاتصال وكلمة المرور وأعد المحاولة.");
  }
  function attach(f?:File,anew=false){
    if(!f)return;
    if(!files.includes(f.type)||!f.size||f.size>limit){say("اختر صورة JPEG أو PNG أو WebP أو ملف PDF حتى 10 ميجابايت.");return}
    if(!draft||anew){choose(current?[current]:[]);archive(!current);reset(anew);set({...fresh(paper),date:"",currency:"",filename:f.name})}else change({filename:f.name});
    setFile(f);setEdit(true);say("");
  }
  // بعد ما تنحفظ الفاتورة في الحدث: نفتح اللي بعدها لو فيه، وإلا نقفل
  useEffect(()=>{
    // بعد آخر وجهة نرجع للمكان الذي بدأ منه: الحدث المفتوح، أو قائمة الفواتير مع رابط يفتح الوجهة
    const done=(e:Event)=>{if(later.length)next();else if(current)close();else{reset();setSent((e as CustomEvent<{id:string;name:string}>).detail??null)}};
    window.addEventListener("bills-sent",done);return ()=>window.removeEventListener("bills-sent",done);
  });
  async function read(local=false){
    if(!draft)return;
    if((draft.vendor||draft.amount||draft.products.some(p=>p.name||p.serial||p.until))&&!(await ask("استبدال الحقول التي يتعرّف عليها المحلّل؟")))return;
    void run(async()=>{
      say("جارٍ تجهيز الفاتورة…");
      const reading=local?{r:parseBill(text),info:"من النص"}:await (await import("@/lib/unifiedReader")).unifiedReader(file!,draft.filename,say);
      const {r,info}=reading;
      const confidence = "confidence" in reading ? reading.confidence : null;
      const quality = confidence==="high"?"ثقة القراءة الذكية مرتفعة":confidence==="medium"?"ثقة القراءة الذكية متوسطة":confidence==="low"?"تحتاج القراءة الذكية إلى تدقيق":"";
      if(!r.vendor&&!r.date&&!r.amount&&!r.invoiceNumber&&!r.products?.length){say(info+" · لم تتضح البيانات. جرّب ملف PDF الأصلي أو صورة أوضح.");return}
      const ps:Product[]=Array.isArray(r.products)?r.products.filter((p:Product)=>p.name).map((p:Product)=>localize({name:p.name,printed:p.printed,sku:p.sku||"",price:p.price||"",qty:qtyField(p.qty),serial:p.serial||"",until:p.until||""})):[];
      change({tax:r.tax!=null&&r.tax>0?String(r.tax):draft.tax,receipt:r.receipt||draft.receipt,vendor:r.vendor||draft.vendor,ref:r.invoiceNumber||(!local&&r.vendor==="مكتبة جرير"&&/^\d{4}$/.test(draft.ref)?"":draft.ref),date:r.date||draft.date,amount:r.amount!=null?String(r.amount):draft.amount,
        currency:SUPPORTED_CURRENCIES.find(c=>c===r.currency)||draft.currency,products:ps.length?ps:draft.products});
      say(t(info)+" · "+[quality&&t(quality),t("راجع البيانات وعدد المنتجات مع الأصل قبل الحفظ."),!r.invoiceNumber&&t("لم يتضح الرقم الكامل."),r.amount==null&&t("الإجمالي غير واضح."),!ps.length&&t("أضف المنتجات يدويًا."),!r.date&&t("لم يتضح تاريخ الشراء."),!r.currency&&t("لم تتضح العملة.")].filter(Boolean).join(" "));
    },"تعذّرت القراءة التلقائية. الأصل ما زال مرفقًا. الصق نص الفاتورة أو أكمل يدويًا.");
  }
  async function save(){
    if(!draft||!db)return;
    const raw=toLatinDigits(draft.amount.trim());
    if(/,\d{3}$/.test(raw))return say("هل الفاصلة للآلاف أم للكسور؟ اكتب بدون فاصل آلاف واستخدم نقطة للكسر.");
    const amount=raw.replace(/[٫,]/g,".");
    if(amount&&(!/^\d+(\.\d{1,3})?$/.test(amount)||!Number.isFinite(Number(amount))))return say("اكتب المبلغ بدون فواصل آلاف، مثل 1250.50");
    const digits=currencyDecimals(draft.currency);
    if((amount.split(".")[1]?.length||0)>digits)return say("عدد المنازل العشرية المسموح لهذه العملة "+digits);
    const tax=toLatinDigits((draft.tax||"").trim()).replace(/[٫,]/g,".");
    // الضريبة لا تظهر للمستخدم (الأسعار والإجمالي شاملة). نحتفظ بها داخليًا فقط إن كانت سليمة
    const taxOk=!!tax&&/^\d+(\.\d{1,3})?$/.test(tax)&&(tax.split(".")[1]?.length||0)<=digits&&(!amount||Number(tax)<Number(amount));
    if(unreadableLine(draft.vendor))return say("اسم المتجر غير مقروء. اكتب الاسم من أصل الفاتورة قبل الحفظ.");
    // بصمة المرفق (الملف المحفوظ أو المرفق الجديد). تعذّرها لا يمنع الحفظ
    const hash=file?await fileHash(file).catch(()=>draft.hash):draft.hash;
    const duplicate=rows.find(r=>r.id!==draft.id&&(sameFile(r,{hash})||normalize(r.vendor)===normalize(draft.vendor)&&(
      (draft.ref.trim()&&normalize(r.ref)===normalize(draft.ref))||
      (r.date===draft.date&&r.currency===draft.currency&&Number(amount)>0&&Number(r.amount)===Number(amount)&&(!r.ref||!draft.ref||!!draft.receipt&&draft.receipt===r.receipt)))));
    if(duplicate&&!(await ask("قد تتكرر الفاتورة مع رقم الحفظ "+paperLabel(duplicate)+" لدى "+duplicate.vendor+". هل تريد المتابعة؟")))return;
    const products=draft.products.filter(p=>p.name.trim()||p.until||p.serial).map(p=>({...p,qty:qtyField(p.qty)}));
    if(draft.products.some(p=>p.qty?.trim()&&cleanQty(p.qty)==null))return say("الكمية لازم تكون رقم أكبر من صفر.");
    if(!draft.vendor.trim()||!draft.currency||!draft.date||products.some(p=>!p.name.trim()||(p.until&&p.until<draft.date)))return say("أكمل المتجر والعملة والتاريخ واسم كل منتج. تأكد أن الضمان لا ينتهي قبل الشراء.");
    const bill={...draft,hash,amount,tax:taxOk&&Number(tax)>0?tax:undefined,products,updated:Math.max(Date.now(),draft.updated+1)};
    void run(async()=>{
      if(!personal&&!draft.updated){
        if(!targets.length||!send)return say("اختر وجهة للحفظ");
        try{await send(targets,bill,file,false)}catch{say("تأكد أن الوجهات مفتوحة ولديك صلاحية الإضافة.")}
        return;
      }
      await commit(db,[{bill,file,expected:draft.updated}],draft.updated?"edit":"add");
      setRows(old=>[bill,...old.filter(x=>x.id!==bill.id)].sort((x,y)=>y.date.localeCompare(x.date)||y.updated-x.updated));
      setPaper(await nextPaper(db));set(bill);setEdit(false);paste("");window.scrollTo(0,0);
      say("حُفظت في «فواتيري» على هذا الجهاز. اكتب "+paperLabel(bill)+" على الورقة وضعها في "+(bill.folder||"الملف بترتيب الأرقام")+".");
      if(send&&targets.length&&!draft.updated){
        try{await send(targets,bill,file,true)}catch{say("حُفظت في فواتيري فقط. تحقق من صلاحيات الوجهات الأخرى.")}
      }
      void navigator.storage?.persist?.().catch(()=>{});
    });
  }
  const hits=(p:Product,i:number)=>{const n=remaining(p.until);return i===0|| (n===null?i===4:i===1?n>=0:i===2?n>=0&&n<=30:n<0)};
  const matches=(b:Bill,i:number)=>i===0||(!b.products.length&&i===4)||b.products.some(p=>hits(p,i));
  const todayKey=localDay();
  const duplicates=useMemo(()=>duplicateGroups(rows),[rows]);
  const prefs=useAlertPrefs();
  const alerts=draft||!prefs.warranty?[]:rows.flatMap(b=>b.products.map(p=>({b,p,days:remaining(p.until,todayKey)}))).filter(a=>a.days!==null&&a.days>=0&&a.days<=30).sort((a,b)=>a.days!-b.days!);
  const mineOnly=useMemo(()=>personalBills(rows,events),[rows,events]);
  const inProjects=useMemo(()=>billPlaces(rows,events,true),[rows,events]);
  const inEvents=useMemo(()=>billPlaces(rows,events,false),[rows,events]);
  const warranties=useMemo(()=>warrantyBills(rows,todayKey),[rows,todayKey]);
  const tally=(xs:{total:number}[])=>xs.reduce((n,x)=>n+x.total,0),placed=tally(inProjects)+tally(inEvents);
  const sections:[BillSection,string,number][]=[["all","الكل",rows.length],["personal","شخصية",mineOnly.length],["projects","المشاريع",tally(inProjects)],["events","الأحداث",tally(inEvents)],["warranty","الضمان",warranties.length]];
  // البحث يشمل كل الأقسام
  const places=q?[]:tab==="projects"?inProjects:tab==="events"?inEvents:[];
  const shelf=q||tab==="all"?rows:tab==="personal"?mineOnly:tab==="warranty"?warranties:rows.filter(b=>places.some(p=>p.bills.includes(b)));
  const searchResults = useMemo(() => {
    if (!q.trim()) return null;
    const matchQuery = invoiceQuery(q);
    const found=rows.filter(b=>matchQuery([paperLabel(b),b.id,b.vendor,b.receipt||"",b.ref,b.amount,b.currency,b.folder,b.notes,b.date,...b.products.flatMap(p=>[p.name,p.printed||"",productLabel(p.name,p.sku),p.serial,p.until,p.sku||"",p.barcode||"",p.price||""])]));
    return {found, prices:priceHistory(found,q)};
  },[rows,q]);
  const found=searchResults?.found ?? (filter ? shelf.filter(b=>matches(b,filter)) : shelf);
  const prices=searchResults?.prices ?? [];
  const report=placeGroups(places.map(p=>p.place),rows,todayKey);
  const monthTotal=(bs:Bill[])=>[...new Set(bs.filter(b=>Number(b.amount)>0).map(b=>b.currency))].map(c=>formatMoney(money$(c).sum(bs.filter(b=>b.currency===c).map(b=>Number(b.amount)||0)),c)).join(" · ");
  // أين ارتبطت الفاتورة: أسماء الأحداث والمشاريع التي سُجلت فيها
  const placeNames=(b:Bill)=>[...inProjects,...inEvents].filter(p=>p.bills.includes(b)).map(p=>p.place.name);
  const row=(b:Bill)=>{
          const products=b.products.filter(p=>hits(p,filter));
          const due=products.map(p=>p.until).filter(d=>d&&d>=localDay()).sort()[0];
          const urgent=due&&Number(remaining(due))<=30;
          const expired=products.some(p=>p.until&&p.until<localDay());
          // القائمة مختصرة: المحل والمبلغ فقط، والتفاصيل (التاريخ، المنتجات، الضمان، رقم الحفظ) داخل الفاتورة
          return <button className="bill-item bill-compact" key={b.id} onClick={()=>open(b)} aria-label={(b.vendor||"فاتورة")+" "+(b.amount?money(b.amount,b.currency):"")}>
            <span className={cx("bill-dot",urgent?"is-soon":expired&&!due?"is-off":"")} aria-hidden/>
            <span className="min-w-0 flex-1 text-start">
              <b className="block truncate">{unreadableLine(b.vendor)?"راجع اسم المتجر":b.vendor||"بدون اسم"}</b>
              {/* التاريخ ورقم الحفظ ومكان ارتباط الفاتورة في سطر صغير، والأصل داخل الفاتورة */}
              <small className="bill-meta">
                {b.date&&<bdi>{b.date}</bdi>}
                <span><span>رقم الحفظ</span> <bdi className="num">{paperLabel(b)}</bdi></span>
                {placeNames(b).length>0&&<span className="truncate" translate="no">{placeNames(b).join("، ")}</span>}
              </small>
            </span>
            <b className="shrink-0 text-teal-800">{b.amount?<><span className="num">{b.amount}</span> <span className="text-xs font-semibold">{b.currency==="SAR"?"ر.س":b.currency}</span></>:"—"}</b>
            <span className="shrink-0 text-ink-500" aria-hidden>›</span>
          </button>};
  function open(b:Bill){
    choose(current?[current]:[]);void run(async()=>{const blob=b.filename?await original(db!,b.id):undefined;setFile(blob);set({...b,products:b.products.map(localize)});window.scrollTo(0,0)});
  }
  const destinations=<section>
    <b>أين تحفظ الفاتورة؟</b>
    {(!draft?.updated)&&<label className="flex items-center gap-2"><input style={{width:20,height:20}} type="checkbox" checked={personal} onChange={e=>archive(e.target.checked)}/>فواتيري · الأصل والضمان</label>}
    {events.filter(e=>!e.archivedAt).map(e=><label className="flex items-center gap-2" key={e.id}><input type="checkbox" style={{width:20,height:20}} checked={targets.includes(e.id)} onChange={()=>choose(a=>a.includes(e.id)?a.filter(x=>x!==e.id):[...a,e.id])}/>{e.type==="project"?"مشروع":"حدث"} · {e.name}</label>)}
    {targets.length>0&&<small>تراجع البنود وتختار الدافع لكل وجهة. {!personal&&!draft?.updated&&!events.some(e=>e.type==="project"&&targets.includes(e.id))&&"لن يُحفظ الملف الأصلي."}</small>}
  </section>;
  return <main onFocus={e=>{const x=e.target;if(x instanceof HTMLInputElement&&x.type==="search")setTimeout(()=>{if(document.activeElement===x&&x.getBoundingClientRect().bottom>(window.visualViewport?.height??innerHeight))x.scrollIntoView({block:"center"})},250)}} onKeyDown={e=>{if(e.key==="Enter"&&e.target instanceof HTMLInputElement&&e.target.type==="search"&&!e.target.form)e.target.blur()}} style={{paddingBottom:"8rem"}} className="bill-book mx-auto min-h-dvh max-w-3xl px-4 pb-24 safe-top">
    <header className="bill-hero hero-live relative -mx-4 !mt-0 overflow-hidden rounded-b-[28px] px-5 pb-5 pt-5 text-white">
      <span aria-hidden className="aurora"><i /><i /><i /></span>
      <div className="flex w-full items-center justify-between gap-3">
        <h1 className="!text-2xl !text-white">{edit?"إدخال فاتورة":"الفواتير"}</h1>
        <button type="button" className="bill-back" onClick={back} disabled={busy}>{edit?"إلغاء":"رجوع"}</button>
      </div>
      {!draft&&rows.length>0&&<div className="stagger mt-3 flex w-full items-end gap-6">
        <div><p className="text-xs text-white/70">فواتير محفوظة</p><p className="num text-3xl font-semibold leading-none">{rows.length}</p></div>
        {alerts.length>0&&<div><p className="text-xs text-white/70">ضمانات تنتهي قريبًا</p><p className="num text-3xl font-semibold leading-none text-saffron-500">{alerts.length}</p></div>}
      </div>}
    </header>
    <p className="text-sm" role="status">{syncLabel}</p>
    {sent&&!draft&&<p className="bill-msg flex flex-wrap items-center gap-2" role="status">حُفظت البنود في {sent.name}.{openEvent&&<button type="button" className="font-semibold underline" onClick={()=>{const id=sent.id;close();void afterBack().then(()=>openEvent(id))}}>افتح {sent.name}</button>}</p>}
    {syncLabel?.startsWith("المزامنة معلّقة")&&<button disabled={!db||busy} onClick={()=>window.dispatchEvent(new CustomEvent("bills-written",{detail:db?.name}))}>إعادة المزامنة الآن</button>}
    {syncLabel?.startsWith("بانتظار")&&<button className="main w-full" onClick={()=>{localStorage.setItem("sync-bills:"+owner,"1");window.dispatchEvent(new CustomEvent("bills-written",{detail:db?.name}))}}>تفعيل المزامنة التلقائية للفواتير والمرفقات مع حسابي</button>}
    <div role="status" className="bill-msg" style={{position:"static"}}>{busy?<span className="flex items-center justify-center gap-2"><Mascot mood="think" size={48} />{msg||"جارٍ التنفيذ…"}</span>:msg}</div>
    <fieldset disabled={busy||!db} className="min-w-0">
      <input hidden ref={camera} type="file" accept="image/*" capture="environment" aria-label="كاميرا" onChange={e=>{attach(e.target.files?.[0]);e.target.value=""}}/>
      <input hidden ref={upload} multiple type="file" accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" aria-label="ملف الفاتورة" onChange={e=>{const chosen=Array.from(e.target.files||[]);if(draft)replace(chosen);else queue(a=>[...a,...chosen]);e.target.value=""}}/>
      {!draft&&<section><h2>إضافة فاتورة</h2>
        <button className="flex w-full items-center justify-center gap-2" style={{border:"2px dashed #91a8b5",padding:".7rem"}} onClick={()=>upload.current?.click()}><IconChip name="receipt" size={18}/>ارفع صورة أو PDF</button>
        {batch.map((f,i)=><button key={i} onClick={()=>queue(a=>a.filter((_,k)=>k!==i))}>{f.name} ×</button>)}
        {batch.length>1&&batch.length<=5&&batch.every(f=>f.type.startsWith("image/"))&&<label className="flex items-center gap-2"><input type="checkbox" checked={asOne} onChange={e=>setAsOne(e.target.checked)}/>صفحات لفاتورة وحدة</label>}
        {batch.length>0&&<button className="main" onClick={()=>pick(batch,true,asOne&&batch.length<=5&&batch.every(f=>f.type.startsWith("image/")))}>{batch.length>1?"اقرأ "+batch.length+" فواتير":"اقرأ"}</button>}
        <div className="grid grid-cols-2 gap-2"><button onClick={()=>camera.current?.click()}>تصوير فاتورة</button><button onClick={()=>{choose(current?[current]:[]);archive(!current);reset();set(fresh(paper));setEdit(true)}}>إدخال يدوي</button></div></section>}
      {draft&&edit&&<div className="grid grid-cols-2 gap-2 my-3">
        <button className="main" onClick={()=>camera.current?.click()}>تصوير فاتورة</button>
        <button onClick={()=>upload.current?.click()}>{file?"تغيير المرفق":"إرفاق صورة أو PDF"}</button>
      </div>}
      {!draft&&duplicates.length>0&&<details className="my-3 rounded-2xl border p-3">
        <summary>فواتير قد تكون مكررة · {duplicates.length} مجموعات</summary>
        <p>نفس الملف، أو تطابق المتجر والرقم والتاريخ والقيمة. راجع النسخ قبل الاعتماد على الإجماليات، فكل نسخة محسوبة.</p>
        {duplicates.map(group=><div key={group[0].id} className="my-2 border-t py-2 break-words">
          <b>{group[0].vendor} · {group[0].date}</b>
          {group.map(b=><button type="button" key={b.id} className="block w-full p-2 text-start" onClick={()=>open(b)}>مراجعة {paperLabel(b)} · {b.amount} {b.currency} · {b.id}</button>)}
        </div>)}
      </details>}
      {!draft?<><div className="flex items-center gap-2"><input className="min-w-0 flex-1" type="search" aria-label="بحث الفواتير" placeholder="المتجر، المنتج، الرقم، مكان الورقة…" value={q} onChange={e=>search(e.target.value)}/>
        <BarcodeScan label="ابحث بباركود المنتج" onCode={c=>search(c)} onMessage={say}/></div>
        {rows.length+placed>0&&!q&&<nav aria-label="أقسام الفواتير" className="no-scrollbar -mx-1 my-3 flex gap-2 overflow-x-auto px-1 text-sm">{sections.map(([key,name,n])=><button type="button" key={key} aria-pressed={tab===key} className={cx("bill-filter shrink-0",!n&&tab!==key&&"opacity-60")} onClick={()=>{go(key);select(0)}}>{name} <span className="bill-count num">{n}</span></button>)}</nav>}
        {tab==="all"&&!q&&<WarrantyList max={3} rows={alerts.map(({b,p,days},i)=>({key:b.id+i,days:days!,until:p.until,name:p.name||"منتج",by:b.vendor,open:()=>open(b)}))} onMore={()=>{go("warranty");select(2)}}/>}
        {tab==="warranty"&&!q&&warranties.length>0&&<div className="my-3 grid grid-cols-2 gap-2 text-sm">{filters.slice(0,4).map((f,i)=><button type="button" key={i} aria-pressed={filter===i} className="bill-filter" onClick={()=>select(i)}>{f} <span className="bill-count num">{warranties.filter(b=>matches(b,i)).length}</span></button>)}</div>}
        {places.map(({place,bills,total})=><div key={place.id} className="my-4">
          <div className="mb-2 flex items-center justify-between gap-2"><h2 className="min-w-0 !text-lg"><span className="block truncate" translate="no">{place.name}</span></h2>
            <button type="button" className="shrink-0 text-sm" onClick={()=>{close();if(place.id!==current)void afterBack().then(()=>openEvent?.(place.id,hasBillsTab(place)))}}>{hasBillsTab(place)?`كل فواتيره (${total})`:"افتحه"}</button></div>
          {bills.map(row)}
          {total>bills.length&&<p className="px-1 text-sm text-ink-500">{bills.length?`و${total-bills.length} محفوظة هناك فقط`:`${total} محفوظة هناك فقط`}</p>}
        </div>)}
        {prices.length>0 && <details className="my-3 rounded-2xl bg-sand-50 p-4">
          <summary className="cursor-pointer font-bold">مقارنة سعر الوحدة</summary>
          <p className="my-2 text-sm">تأكد من تطابق حجم العبوة والوحدة. عند غياب الرموز نعتمد على تطابق الاسم.</p>
          {prices.slice(0,5).map((group,i)=><div key={i} className="my-3">
            <b translate="no">{group.label}</b>
            {group.entries.map(({bill,price},j)=><button type="button" key={bill.id+j}
              onClick={()=>open(bill)} className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 border-b border-sand-200 text-start">
              <span translate="no">{bill.vendor} · <bdi>{bill.date}</bdi></span>
              <b className="num">{formatMoney(price,group.currency)}</b>
            </button>)}
          </div>)}
        </details>}
        {(tab==="warranty"&&!q?[{key:"",bills:found}]:billsByMonth(places.length?[]:found)).map(m=><div key={m.key||"none"} className="my-4">
          {(tab!=="warranty"||q)&&<h2 className="mb-2 flex items-baseline justify-between gap-2 !text-lg"><span>{m.key?formatMonth(m.key):"بدون تاريخ"}</span><span className="num text-sm text-ink-500">{monthTotal(m.bills)}</span></h2>}
          {m.bills.map(row)}
        </div>)}
        {!found.length&&!places.length&&db&&<div className="py-6 text-center">{q?<p>لا توجد نتائج مطابقة.</p>:!rows.length&&tab==="all"?<><Mascot mood="hello" size={120} className="mx-auto" /><p className="mt-1">أضف أول فاتورة ليظهر رقمها ومكانها وضمان منتجاتها هنا.</p></>:<p>{NONE[tab]}</p>}</div>}
        {report.length>0?<div className="bill-export my-2 flex flex-wrap items-center gap-2 text-sm"><span className="text-ink-500">{tab==="projects"?"تقرير فواتير المشاريع":"تقرير فواتير الأحداث"}:</span>
          <button type="button" onClick={()=>{downloadText(billGroupsCsv(report,tab==="projects"?"المشروع":"الحدث"),"fawateer-"+tab+"-"+localDay()+".csv");say("نُزّل ملف Excel (CSV).")}}>Excel</button>
          <button type="button" onClick={()=>printBills(billGroupsPrintHtml(report,t(tab==="projects"?"تقرير فواتير المشاريع":"تقرير فواتير الأحداث"),localDay()))}>PDF</button>
          <p className="w-full text-xs text-ink-500">كل فاتورة تحت اسم وجهتها بالمبلغ المسجّل فيها، ومجموع لكل وجهة.</p>
        </div>:found.length>0&&<div className="bill-export my-2 flex items-center gap-2 text-sm"><span className="text-ink-500">تصدير {found.length===rows.length?"كل الفواتير":"النتائج ("+found.length+")"}:</span>
          <button type="button" onClick={()=>{download(new Blob([billsCsv(found,localDay())],{type:"text/csv;charset=utf-8"}),"fawateer-"+localDay()+".csv");say("نُزّل ملف Excel (CSV).")}}>Excel</button>
          <button type="button" onClick={()=>printBills(billsPrintHtml(found,localDay()))}>PDF</button>
        </div>}
        {shelf.length>0&&<BillReport key={tab} rows={shelf} open={open}/>}

        <details><summary>النسخ الاحتياطي والاستعادة</summary>
          <p>النسخة تشمل الأصول والمنتجات. احفظ كلمة مرور النسخة في مكان آمن، لا يمكن استعادتها. الاستيراد يتجاوز الأرقام الموجودة.</p>
          <label>كلمة مرور مستقلة للنسخة<input type="password" autoComplete="new-password" value={pass} onChange={e=>password(e.target.value)}/></label>
          <label>تأكيد كلمة المرور عند التصدير<input type="password" autoComplete="new-password" value={again} onChange={e=>confirmPass(e.target.value)}/></label>
          {cloud&&<section><h2>نسخة سابقة بكلمة مرور</h2><div className="bill-row"><button onClick={()=>syncCloud("sync")}>استعادة النسخة القديمة</button><button onClick={()=>syncCloud("remove")}>حذف النسخة القديمة</button></div></section>}
          <button disabled={!rows.length} onClick={()=>{if(pass.length<10||pass!==again)return say("اكتب 10 أحرف على الأقل وأكّد كلمة المرور.");void run(async()=>{download(await backup(db!,rows,pass),"Hasba-"+localDay()+".hsb");password("");confirmPass("");say("تم تجهيز النسخة. تأكد من حفظ الملف.")})}}>تصدير نسخة مشفّرة</button>
          <label>استعادة ملف HSB<input type="file" accept=".hsb" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(!f||!pass)return say("أدخل كلمة مرور النسخة أولًا.");void run(async()=>{const [added,skipped,changed]=await restore(db!,f,pass);setPaper(await nextPaper(db!));setRows(await list(db!));password("");confirmPass("");say("تمت إضافة "+added+" وتجاوز "+skipped+" من الأرقام الموجودة."+(changed?" أرقام أعيد تخصيصها: "+changed:""))},"تعذّرت الاستعادة. تحقّق من الملف وكلمة المرور ومساحة التخزين.")}}/></label>
        </details>
    <details><summary>أين تُحفظ فواتيري؟</summary>
      <p>يحفظ زر «حفظ في فواتيري» البيانات والمرفق داخل هذا المتصفح. حذف بيانات الموقع قد يمسح فواتيرك.</p>
      <p>زر «تحميل الفاتورة» يحفظ ملفًا واحدًا في تنزيلات جهازك. لحفظ كل فواتيرك، ارجع لقائمة الفواتير وافتح «النسخ الاحتياطي والاستعادة».</p>
      <p>للحساب المتصل، تتزامن الفواتير ومرفقاتها المشفّرة تلقائيًا مع حسابك، بما في ذلك الحذف. انتظر ظهور «تمت المزامنة» قبل تغيير الجهاز.</p>
    </details>
        </>:<>
        <article>{count>1&&<div className="bill-row my-2 items-center"><b>فاتورة {count-later.length} من {count}</b>{later.length>0&&<button type="button" onClick={async ()=>{if(edit&&!(await ask("تتخطى هذي الفاتورة بدون حفظ؟")))return;next()}}>{edit?"تخطَّ":"التالية"} · بقي {later.length}</button>}</div>}{!edit&&<div className="rounded-2xl bg-teal-900 p-4 text-white"><h2>{unreadableLine(draft.vendor)?"اسم غير مقروء · راجع الأصل وعدّل المتجر":draft.vendor}</h2><p className="text-2xl font-bold">{draft.amount&&money(draft.amount,draft.currency)}</p><span>{draft.date}</span></div>}{(personal||draft.updated>0)&&<h2>رقم الحفظ <bdi>{paperLabel(draft)}</bdi></h2>}
        {!edit&&send&&<details><summary>نسخ إلى حدث أو مشروع</summary>
          {destinations}<button className="main w-full" disabled={!targets.length} onClick={()=>void run(()=>send(targets,draft,file,true),"تعذّر فتح الوجهات، راجع صلاحياتك.")}>مراجعة الوجهات</button>
        </details>}
        {file&&<>
          <div className="grid grid-cols-2 gap-2"><Preview file={file} title={draft.vendor||"الفاتورة"}/><button onClick={()=>download(file,paperLabel(draft)+"-"+draft.filename)}>تحميل الفاتورة</button></div>
          {edit&&<button className="main w-full" onClick={()=>read()}>اقرأ الفاتورة</button>}
        </>}
        {edit?<>
          <details><summary>تحليل نص منسوخ على الجهاز</summary><textarea aria-label="نص الفاتورة" value={text} onChange={e=>paste(e.target.value)}/><button disabled={!text.trim()} onClick={()=>read(true)}>استخراج البيانات</button></details>
          <label>المتجر أو الجهة<input value={draft.vendor} onChange={e=>change({vendor:e.target.value})}/></label>
          <label>رقم الفاتورة الكامل أو الباركود<input dir="ltr" value={draft.ref} onChange={e=>change({ref:e.target.value})}/></label>
          {draft.receipt&&<label>رقم الإيصال المختصر<input dir="ltr" value={draft.receipt} onChange={e=>change({receipt:e.target.value})}/></label>}
          <label>تاريخ الشراء<input type="date" value={draft.date} onChange={e=>change({date:e.target.value})}/></label>
          <div className="bill-row"><label>الإجمالي<input inputMode="decimal" value={draft.amount} onChange={e=>change({amount:e.target.value})}/></label>
          <label>العملة<select value={draft.currency} onChange={e=>change({currency:e.target.value})}><option value="">اختر العملة</option>{SUPPORTED_CURRENCIES.map(c=><option key={c} value={c}>{c==="SAR"?"ريال سعودي":c}</option>)}</select></label></div>
          {draft.tax && Number(draft.tax)>0 && <p><span>الضريبة المرصودة ضمن الإجمالي</span> · <bdi>{draft.tax}</bdi></p>}
          <label>مكان النسخة الورقية<input placeholder="الدولاب 1 · الملف الأزرق · الجيب 4" value={draft.folder} onChange={e=>change({folder:e.target.value})}/></label>
          <label>ملاحظات<input value={draft.notes} onChange={e=>change({notes:e.target.value})}/></label>
          <h2>المنتجات والضمان</h2>
          {draft.products.map((p,i)=><section key={i}>
            <label>الصنف {i+1} كما في الفاتورة<input dir="auto" value={p.printed??p.name} onChange={e=>product(i,{printed:e.target.value,...(!p.name||p.name===p.printed?{name:e.target.value}:{})})}/></label>
            <label>الترجمة العربية<input value={p.name} onChange={e=>product(i,{printed:p.printed??p.name,name:e.target.value})}/></label>
            <label>باركود المنتج<span className="flex items-center gap-2"><input className="min-w-0 flex-1" dir="ltr" inputMode="numeric" value={p.barcode||""} onChange={e=>product(i,{barcode:e.target.value})}/><BarcodeScan label={"صوّر باركود الصنف "+(i+1)} onCode={c=>product(i,{barcode:c})} onMessage={say}/></span></label>
            <div className="bill-row"><label>رقم الصنف<input dir="ltr" value={p.sku||""} onChange={e=>product(i,{sku:e.target.value})}/></label>
            <label>الكمية<input inputMode="decimal" placeholder="1" value={p.qty??""} onChange={e=>{const to=cleanQty(e.target.value)??1,total=Number(p.price);product(i,{qty:e.target.value,...(p.price&&Number.isFinite(total)&&to!==qtyOf(p)?{price:String(rescale(total,qtyOf(p),to,draft.currency))}:{})})}}/></label></div>
            <label>إجمالي الصنف{qtyOf(p)!==1&&Number(p.price)>0&&<small> · سعر الوحدة {unitPrice(Number(p.price),qtyOf(p),draft.currency)}</small>}<input inputMode="decimal" value={p.price||""} onChange={e=>product(i,{price:e.target.value})}/></label>
            <label>الرقم التسلسلي<input value={p.serial} onChange={e=>product(i,{serial:e.target.value})}/></label>
            <label>انتهاء الضمان<input type="date" value={p.until} onChange={e=>product(i,{until:e.target.value})}/></label>
            <div className="bill-row">{[6,12,24].map(n=><button key={n} disabled={!draft.date} onClick={()=>product(i,{until:expiry(draft.date,n)})}>{n} شهر</button>)}<button onClick={()=>change({products:draft.products.filter((_,k)=>k!==i)})}>إزالة المنتج</button></div>
          </section>)}
          <button onClick={()=>change({products:[...draft.products,blank()]})}>+ منتج آخر</button>
          <p>اختصارات المدة تحسب من تاريخ الشراء. راجع تاريخ كل ضمان حسب شروط البائع.</p>
          {!draft.updated&&destinations}
          <button className="main w-full" onClick={save}>{draft.updated?"حفظ التعديلات":targets.length?personal?"حفظ في فواتيري ومراجعة الوجهات":"مراجعة الوجهات":"حفظ في فواتيري"}</button>
        </>:<>
          <p>رقم الفاتورة · <bdi>{draft.ref||"غير محدد"}</bdi>{draft.receipt&&" · إيصال "+draft.receipt}</p>
          {draft.folder&&<p>مكان الورقة · {draft.folder}</p>}{draft.notes&&<p>{draft.notes}</p>}<h2>المنتجات والضمان</h2>
          {draft.products.map((p,i)=><section key={i}><b dir="auto">{p.printed||p.name}</b>{p.printed&&p.printed!==p.name&&<span>{p.name}</span>}
            {p.price&&<p>{qtyOf(p)!==1&&<>الكمية {qtyOf(p)} × {money(String(unitPrice(Number(p.price),qtyOf(p),draft.currency)),draft.currency)} = </>}{money(p.price,draft.currency)}</p>}
            {p.sku&&<p>رقم الصنف · <bdi>{p.sku}</bdi></p>}
            {p.barcode&&<p>الباركود · <bdi>{p.barcode}</bdi></p>}
            {p.serial&&<p>الرقم التسلسلي · <bdi>{p.serial}</bdi></p>}
            <p>الضمان · {p.until} {badge(p.until)}</p>
          {p.until&&p.until>=localDay()&&<button onClick={()=>reminder(draft,p,i)}>إضافة الضمان للتقويم</button>}</section>)}
          <div className="bill-row"><button className="main" onClick={()=>setEdit(true)}>تعديل</button>
          <button onClick={()=>window.print()}>طباعة بطاقة الملف</button><button onClick={()=>void navigator.clipboard.writeText(paperLabel(draft)).then(()=>say("نُسخ رقم الحفظ"),()=>say(paperLabel(draft)))}>نسخ الرقم</button>
          <button onClick={async ()=>{if((await ask("حذف الفاتورة وأصلها؟ ينتقل الحذف إلى كل الأجهزة المرتبطة عند المزامنة.")))void run(async()=>{await commit(db!,[{bill:draft}],"remove");setRows(rows.filter(x=>x.id!==draft.id));reset()})}}>حذف</button></div>
        </>}
        </article></>}
    </fieldset>
  </main>;
}
