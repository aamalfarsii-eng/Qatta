"use client";

import { useState } from "react";
import { currencyDecimals } from "@/lib/accounting";
import { formatMoney, parseAmountInput } from "@/lib/format";
import { spendingPreview } from "@/lib/spendingPreview";

export function SpendingPreview({balance,fixed,saving,days,payday,currency}:{
  balance:number;fixed:number;saving:number;days:number;payday:boolean;currency:string;
}) {
  const [entry,setEntry]=useState("");
  const fmt=(n:number)=>formatMoney(n,currency);
  const price=entry.trim()?parseAmountInput(entry):0;
  const valid=price!=null && price>=0 && price<=1e9 && Number(price.toFixed(currencyDecimals(currency)))===price;
  const result=spendingPreview(balance,fixed,saving,days,valid?price:0,currency);
  return <details className="rounded-2xl border border-sand-200 bg-surface p-4 text-ink-900">
    <summary className="cursor-pointer text-sm font-semibold">
      <span>{payday ? "المتاح حتى الراتب" : "المتاح حتى نهاية الشهر"}</span>
      <strong className="num mx-2 text-lg">{fmt(result.available)}</strong>
      <span className="mt-1 block text-teal-800">جرّب عملية شراء</span>
    </summary>
    <dl className="my-3 space-y-2 text-sm">
      {([["الرصيد الحالي",balance],["الثابت غير المدفوع",fixed],["المتبقي لهدف الادخار",saving]] as const)
        .map(([label,value])=><div className="flex flex-wrap justify-between gap-2" key={label}><dt>{label}</dt><dd className="num">{fmt(value)}</dd></div>)}
    </dl>
    <p className="mb-3 text-sm text-ink-700">تقدير من الرصيد الحالي بعد حجز الثابت والادخار المتبقيين لهذا الشهر فقط. لا يشمل دخلًا منتظرًا أو التزامات الشهر التالي.</p>
    <label className="block text-sm font-semibold">قيمة الشراء التجريبية
      <input className="mt-1 block min-h-12 w-full rounded-xl border border-sand-200 px-3" inputMode="decimal" maxLength={20}
        placeholder="0" value={entry} onChange={e=>setEntry(e.target.value)} aria-invalid={!valid}/>
    </label>
    <output className="mt-3 block rounded-xl bg-sand-50 p-3 text-sm" aria-live="polite">
      {valid ? <>
        <span>{result.after<0 ? "العجز بعد الشراء" : "الرصيد بعد الشراء"}</span> <b className="num">{fmt(Math.abs(result.after))}</b>
        <span className="mt-2 block">المتاح يوميًا <b className="num">{fmt(result.daily)}</b> · <bdi>{days}</bdi> يوم</span>
      </> : "أدخل مبلغًا صحيحًا بعملة الحساب"}
    </output>
    <p className="mt-2 text-xs text-ink-700">للمحاكاة فقط. لن تُسجّل أي عملية.</p>
  </details>;
}
