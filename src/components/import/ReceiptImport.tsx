"use client";

import { useRef, useState } from "react";
import type { BudgetEvent, CategoryKey } from "@/types/budget";
import { formatMoney } from "@/lib/format";
import type {Bill} from "@/lib/bills";
import {digitsFor,receiptSummary} from "@/lib/receiptReview";
import { type ParsedReceipt } from "@/lib/receipt";

import { AmountInput, Button, Card, SectionTitle, Select, TextInput, cx } from "../ui";
import {useRate} from "../budget/useRate";
import { IconChip } from "../Icon";

export interface ReceiptRow {
  title: string;
  amount: number;
  phaseId?:string|null;
  categoryKey: CategoryKey;
}

/** صورة أو أكثر لنفس الفاتورة، تطلع أسطرها بنود تراجعها قبل الحفظ */
export function ReceiptImport({
  event,incoming,openBills,cancel,
  categories,
  onAdd,
}: {
  incoming?:Bill;openBills:(files?:File[])=>void;cancel:()=>void;event: BudgetEvent;
  categories: { key: CategoryKey; label: string }[];
  onAdd: (rows: ReceiptRow[], meta: { vendor: string | null; date: string | null; currency: string;rate:number }) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const fallback=categories[0]?.key??"supplies";
  const fileRef=useRef<HTMLInputElement>(null);
  const result:ParsedReceipt|null=incoming?{vendor:incoming.vendor,date:incoming.date,currency:incoming.currency,total:Number(incoming.amount)||null,lines:[],confidence:"medium"}:null;
  const [vendor,setVendor]=useState(incoming?.vendor||"");
  const [rows,setRows]=useState<(ReceiptRow & {on:boolean})[]>(()=>{
    if(!incoming)return [];
    const products=incoming.products.length?incoming.products:[{name:incoming.vendor,price:incoming.amount}];
    return products.map(p=>({title:p.name,amount:Number(p.price)||(products.length===1?Number(incoming.amount)||0:0),categoryKey:fallback,on:true}));
  });
  const addFiles=(l:FileList|null)=>{
    const all=[...files,...Array.from(l||[])];
    if(all.length>5||all.length>1&&all.some(f=>f.type==="application/pdf"))return alert("اختر حتى ٥ صور أو ملف PDF واحد");
    setFiles(all);
  };
  const currency = result?.currency || event.baseCurrency;
  const {rate,hint,setRate}=useRate(currency,event.baseCurrency);
  const chosen = rows.filter((r) => r.on && r.amount > 0 && r.title.trim());
  const [phase,setPhase]=useState("");
  const phases=event.type==="project"?event.phases??[]:[];
  const {sum,gap,mixed,phase:single}=receiptSummary(chosen,currency,result?.total??null,phase);
  const incomplete=rows.some(r=>r.on&&(!r.title.trim()||!(r.amount>0)));
  const patch = (i: number, p: Partial<ReceiptRow & { on: boolean }>) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const save = (asOne: boolean) => {
    if(!rate||rate<=0)return;
    const meta = {rate, vendor: vendor.trim() || null, date: result?.date ?? null, currency };
    if(asOne&&mixed)return;
    if (asOne) onAdd([{phaseId:single||null, title: vendor.trim() || "فاتورة", amount: result?.total ?? sum, categoryKey: chosen[0]?.categoryKey ?? fallback }], meta);
    else onAdd(chosen.map(({ title, amount, categoryKey,phaseId }) => ({phaseId:(phaseId??phase)||null, title: title.trim(), amount, categoryKey })), meta);
  };

  return (
    <div className="space-y-4">
      {!incoming&&<Card className="p-4">
        <SectionTitle hint="صوّر الفاتورة، ولو طويلة صوّرها على أكثر من صورة. تطلع لك الأسطر بنود تراجعها قبل الحفظ">فاتورة فيها أكثر من بند</SectionTitle>
        <button
          onClick={() => fileRef.current?.click()}
          className={cx(
            "flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-sm transition",
            files.length ? "border-teal-600 bg-teal-50 text-teal-900" : "border-sand-300 text-ink-500 hover:border-teal-600",
          )}
        >
          <IconChip name="receipt" size={24} className="!size-14" />
          <span className="mt-2">{files.length ? `${files.length} ${files.length === 1 ? "صورة" : "صور"}، اضغط تضيف ثانية` : "صوّر الفاتورة أو اختر صورها"}</span>
          <span className="text-xs text-ink-500">لحد 5 صور، أو ملف PDF</span>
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
        {files.length>1&&<p>ستُجمع الصور بالترتيب في صورة واحدة.</p>}
        <Button className="mt-3 w-full" onClick={()=>openBills(files)} disabled={!files.length}>اقرأ الفاتورة</Button>
        <Button className="mt-2 w-full" variant="secondary" onClick={()=>openBills()}>اختيار من فواتيري</Button>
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
              <li key={i} className={cx("grid grid-cols-[auto_minmax(0,1fr)_5.5rem] items-center gap-2 py-2", !r.on && "opacity-45")}>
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
                </div>
                <AmountInput precision={digitsFor(currency)} value={r.amount} onCommit={(v) => patch(i, { amount: v ?? 0 })} ariaLabel="المبلغ" className="h-9 tabular-nums" />
                {!!phases.length&&<Select className="col-span-2 col-start-2 min-w-0 text-sm" aria-label={"مرحلة "+r.title} value={r.phaseId??"default"} onChange={e=>patch(i,{phaseId:e.target.value==="default"?undefined:e.target.value})}>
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
          {gap != null && gap !== 0 && (
            <p className="mt-1 text-xs text-ink-500">
              مجموع الفاتورة {formatMoney(result.total ?? 0, currency)}، والفرق <span className={gap > 0 ? "text-over-600" : "text-save-600"}>{formatMoney(Math.abs(gap), currency)}</span>. راجع الأسطر قبل التأكيد.
            </p>
          )}
          {result.confidence === "low" && <p className="mt-1 text-xs text-over-600">الصورة مو واضحة مرة، راجع المبالغ زين.</p>}
          {mixed&&<p className="text-sm">للحفاظ على توزيع المراحل، أضف البنود منفصلة.</p>}
          {incomplete&&<p role="alert">أكمل اسم وسعر كل بند محدد أو ألغِ اختياره.</p>}
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Button onClick={() => save(false)} disabled={incomplete||!rate||rate<=0||!chosen.length}>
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

