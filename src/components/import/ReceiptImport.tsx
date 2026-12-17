"use client";
import { tell } from "@/lib/dialog";

import { useRef, useState } from "react";
import type { BudgetEvent, CategoryKey } from "@/types/budget";
import { formatMoney } from "@/lib/format";
import type {Bill} from "@/lib/bills";
import {digitsFor,receiptSummary} from "@/lib/receiptReview";
import { type ParsedReceipt } from "@/lib/receipt";
import {spreadTax,taxPlacement} from "@/lib/receiptTax";
import {cleanQty,qtyOf,rescale,unitPrice,withQty} from "@/lib/quantity";

import { AmountInput, Button, Card, SectionTitle, Select, TextInput, cx } from "../ui";
import {useRate} from "../budget/useRate";
import { IconChip } from "../Icon";

export interface ReceiptRow {
  title: string;
  amount: number;
  phaseId?:string|null;
  categoryKey: CategoryKey;
}

/** فاتورة أو أكثر، كل ملف فاتورة لحاله، وتطلع أسطرها بنود تراجعها قبل الحفظ */
export function ReceiptImport({
  event,incoming,openBills,cancel,
  categories,
  onAdd,
}: {
  incoming?:Bill;openBills:(files?:File[],seed?:Partial<Bill>,long?:boolean)=>void;cancel:()=>void;event: BudgetEvent;
  categories: { key: CategoryKey; label: string }[];
  onAdd: (rows: ReceiptRow[], meta: { vendor: string | null; date: string | null; currency: string;rate:number }) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const fallback=categories[0]?.key??"supplies";
  const fileRef=useRef<HTMLInputElement>(null);
  const cameraRef=useRef<HTMLInputElement>(null);
  const result:ParsedReceipt|null=incoming?{vendor:incoming.vendor,date:incoming.date,currency:incoming.currency,total:Number(incoming.amount)||null,lines:[],confidence:"medium"}:null;
  const [vendor,setVendor]=useState(incoming?.vendor||"");
  const [rows,setRows]=useState<(ReceiptRow & {on:boolean;qty:number})[]>(()=>{
    if(!incoming)return [];
    const products=incoming.products.length?incoming.products:[{name:incoming.vendor,price:incoming.amount}];
    return products.map(p=>({title:p.name,qty:qtyOf(p as {qty?:string}),amount:Number(p.price)||(products.length===1?Number(incoming.amount)||0:0),categoryKey:fallback,on:true}));
  });
  const [long,setLong]=useState(false);
  const addFiles=(l:FileList|null)=>{
    const all=[...files,...Array.from(l||[])];
    if(all.length>10)return void tell("الحد 10 فواتير في المرة");
    setFiles(all);
  };
  const pages=files.length>1&&files.length<=5&&files.every(f=>f.type.startsWith("image/"));
  // الضريبة حقل لحاله في الفاتورة. عند إضافة البنود نوزعها عليها عشان المجموع يطابق المدفوع
  const tax=incoming&&Number(incoming.tax)>0?Number(incoming.tax):null;
  const base=incoming?.products.length?incoming.products.reduce((s,p)=>s+(Number(p.price)||0),0):0;
  // نضيف الضريبة على البنود فقط إذا كانت أسعارها قبل الضريبة. لو تشملها (أو ما اتضح) ما نضيفها، عشان ما تنحسب مرتين
  const placement=taxPlacement(base,tax,incoming?Number(incoming.amount)||null:null,incoming?.currency||event.baseCurrency,incoming?.products.length||1);
  const [withTax,setWithTax]=useState(placement==="excluded");
  const [acceptGap,setAcceptGap]=useState(false);
  const currency = result?.currency || event.baseCurrency;
  const {rate,hint,setRate}=useRate(currency,event.baseCurrency);
  const picked = rows.filter((r) => r.on && r.amount > 0 && r.title.trim());
  const shared = tax&&base>0&&withTax?spreadTax(picked.map(r=>r.amount),tax,base,currency):null;
  const chosen = shared?picked.map((r,i)=>({...r,amount:shared[i]})):picked;
  const [phase,setPhase]=useState("");
  const phases=event.type==="project"?event.phases??[]:[];
  const {sum,gap,mixed,phase:single}=receiptSummary(chosen,currency,result?.total??null,phase);
  const incomplete=rows.some(r=>r.on&&(!r.title.trim()||!(r.amount>0)));
  // مجموع البنود أكبر من الفاتورة، أو كل البنود مختارة ولا تطابق الإجمالي: نطلب تأكيدًا صريحًا قبل الحفظ
  const allPicked=chosen.length===rows.length;
  const needsConfirm=gap!=null&&(gap<0||(allPicked&&gap!==0));
  const patch = (i: number, p: Partial<ReceiptRow & { on: boolean; qty: number }>) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const save = (asOne: boolean) => {
    if(!rate||rate<=0)return;
    const meta = {rate, vendor: vendor.trim() || null, date: result?.date ?? null, currency };
    if(asOne&&mixed)return;
    if (asOne) onAdd([{phaseId:single||null, title: vendor.trim() || "فاتورة", amount: result?.total ?? sum, categoryKey: chosen[0]?.categoryKey ?? fallback }], meta);
    else onAdd(chosen.map(({ title, qty, amount, categoryKey,phaseId }) => ({phaseId:(phaseId??phase)||null, title: withQty(title.trim(),qty), amount, categoryKey })), meta);
  };

  return (
    <div className="space-y-4">
      {!incoming&&<Card className="p-4">
        <SectionTitle>إضافة فاتورة</SectionTitle>
        <button
          onClick={() => fileRef.current?.click()}
          className={cx(
            "flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-sm transition",
            files.length ? "border-teal-600 bg-teal-50 text-teal-900" : "border-sand-300 text-ink-500 hover:border-teal-600",
          )}
        >
          <IconChip name="receipt" size={24} className="!size-14" />
          <span className="mt-2">{files.length ? `${files.length} ${files.length === 1 ? "فاتورة" : "فواتير"} · أضف` : "ارفع صورة أو PDF"}</span>
        </button>
        <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        {files.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {files.map((f, i) => (
              <button key={i} onClick={() => setFiles((l) => l.filter((_, j) => j !== i))} className="rounded-full bg-sand-100 px-2.5 py-1 text-2xs text-ink-700 hover:bg-over-50" aria-label={`شيل ${f.name}`}>
                {f.type === "application/pdf" ? "📄" : "🖼"} {i + 1} ✕
              </button>
            ))}
          </div>
        )}
        {pages&&<label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" className="accent-teal-700" checked={long} onChange={e=>setLong(e.target.checked)}/>صفحات لفاتورة وحدة</label>}
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" aria-label="كاميرا" onChange={(e) => { const f=e.target.files?.[0]; e.target.value = ""; if(f)openBills([f]); }} />
        {files.length>0&&<Button className="mt-3 w-full" onClick={()=>openBills(files,undefined,pages&&long)}>{files.length>1?`اقرأ ${files.length} فواتير`:"اقرأ"}</Button>}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={()=>cameraRef.current?.click()}>تصوير فاتورة</Button>
          <Button variant="secondary" onClick={()=>openBills()}>اختيار من فواتيري</Button>
        </div>
      </Card>}
      {incoming&&<div className="p-3"><b>مراجعة الإضافة إلى {event.name}</b><p>راجع الأسعار قبل تسجيل المصروف.</p><button onClick={cancel}>إلغاء والعودة للفاتورة</button></div>}
      {result && (
        <Card className="p-4">
          <div className="grid grid-cols-2 gap-2">
            <TextInput value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="الجهة" aria-label="الجهة" />
            <p className="self-center text-xs text-ink-500">{result.date ?? "بدون تاريخ"} · {currency}</p>
          </div>
          {currency!==event.baseCurrency&&<label>قيمة وحدة {currency} بعملة {event.baseCurrency}<AmountInput value={rate} onCommit={setRate} precision={8} nullable/><small>{hint}</small></label>}
          {!!phases.length&&<label className="mt-3 block text-sm">المرحلة الافتراضية
            <Select value={phase} onChange={e=>setPhase(e.target.value)}><option value="">بدون مرحلة</option>{phases.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</Select>
          </label>}
          <ul className="mt-3 divide-y divide-sand-100">
            {rows.map((r, i) => (
              <li key={i} className={cx("grid grid-cols-[auto_minmax(0,1fr)_3.5rem_5.5rem] items-center gap-2 py-2", !r.on && "opacity-45")}>
                <input type="checkbox" checked={r.on} onChange={(e) => patch(i, { on: e.target.checked })} className="accent-teal-700" aria-label={`ضمّن ${r.title}`} />
                <div className="min-w-0 space-y-1">
                  <TextInput value={r.title} onChange={(e) => patch(i, { title: e.target.value })} className="h-9" aria-label="اسم البند" />
                  {categories.length > 1 && (
                    <Select value={r.categoryKey} onChange={(e) => patch(i, { categoryKey: e.target.value as CategoryKey })} className="h-8 text-xs" aria-label="التصنيف">
                      {categories.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </Select>
                  )}
                  {r.qty!==1&&r.amount>0&&<p className="text-2xs text-ink-500 tabular-nums">سعر الوحدة {formatMoney(unitPrice(r.amount,r.qty,currency),currency)}</p>}
                </div>
                <label className="text-center text-2xs text-ink-500">الكمية<AmountInput precision={3} value={r.qty} onCommit={(v) => { const to=cleanQty(v)??1; patch(i, { qty: to, amount: rescale(r.amount, r.qty, to, currency) }); }} ariaLabel={"كمية "+r.title} className="h-9 text-center tabular-nums" /></label>
                <label className="text-center text-2xs text-ink-500">الإجمالي<AmountInput precision={digitsFor(currency)} value={r.amount} onCommit={(v) => patch(i, { amount: v ?? 0 })} ariaLabel="المبلغ" className="h-9 tabular-nums" /></label>
                {!!phases.length&&<Select className="col-span-3 col-start-2 min-w-0 text-sm" aria-label={"مرحلة "+r.title} value={r.phaseId??"default"} onChange={e=>patch(i,{phaseId:e.target.value==="default"?undefined:e.target.value})}>
                  <option value="default">حسب الاختيار العام · {phases.find(p=>p.id===phase)?.title||"بدون مرحلة"}</option>
                  <option value="">بدون مرحلة</option>{phases.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}
                </Select>}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-baseline justify-between text-sm">
            <span className="text-ink-500">المختار {chosen.length} من {rows.length}</span>
            <span className="tabular-nums">{formatMoney(sum, currency)}</span>
          </div>
          {tax!=null&&<div className="mt-1 flex items-baseline justify-between text-sm text-ink-500">
            {base>0?<label className="flex items-center gap-2"><input type="checkbox" className="accent-teal-700" checked={withTax} onChange={e=>{setWithTax(e.target.checked);setAcceptGap(false)}}/>أضف الضريبة على البنود</label>:<span>الضريبة</span>}
            <span className="tabular-nums">{formatMoney(tax, currency)}</span>
          </div>}
          {tax!=null&&base>0&&<p className="mt-1 text-xs text-ink-500">{placement==="included"?"أسعار البنود تشمل الضريبة، فلن تُضاف مرة ثانية.":placement==="excluded"?"أسعار البنود قبل الضريبة، فتوزَّع الضريبة عليها.":"تأكد هل أسعار البنود تشمل الضريبة قبل الإضافة."}</p>}
          {gap != null && gap !== 0 && (
            <p className="mt-1 text-xs text-ink-500">
              مجموع الفاتورة {formatMoney(result.total ?? 0, currency)}، والفرق <span className={gap > 0 ? "text-over-600" : "text-save-600"}>{formatMoney(Math.abs(gap), currency)}</span>. راجع الأسطر قبل التأكيد.
            </p>
          )}
          {result.confidence === "low" && <p className="mt-1 text-xs text-over-600">الصورة مو واضحة مرة، راجع المبالغ زين.</p>}
          {mixed&&<p className="text-sm">للحفاظ على توزيع المراحل، أضف البنود منفصلة.</p>}
          {incomplete&&<p role="alert">أكمل اسم وسعر كل بند محدد أو ألغِ اختياره.</p>}
          {needsConfirm&&<label className="mt-2 flex items-start gap-2 rounded-xl bg-saffron-100 p-3 text-sm text-saffron-800"><input type="checkbox" className="mt-1 accent-teal-700" checked={acceptGap} onChange={e=>setAcceptGap(e.target.checked)}/>المجموع {formatMoney(sum,currency)} لا يطابق إجمالي الفاتورة {formatMoney(result.total??0,currency)}. أؤكد الإضافة بهذا الفرق.</label>}
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Button onClick={() => save(false)} disabled={incomplete||!rate||rate<=0||!chosen.length||(needsConfirm&&!acceptGap)}>
              أضف {chosen.length} {chosen.length === 1 ? "بند" : "بنود"}
            </Button>
            <Button variant="secondary" onClick={() => save(true)} disabled={mixed||!rate||rate<=0||(!result.total&&!chosen.length)}>
              أضف كامل الفاتورة · {formatMoney(result.total??sum,currency)}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

