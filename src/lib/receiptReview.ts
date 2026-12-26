import {minorUnits} from "./minorUnits.ts";
import {currencyDecimals} from "./accounting.ts";
export function digitsFor(currency:string){
 return currencyDecimals(currency);
}
export function receiptSummary(rows:{amount:number;phaseId?:string|null}[],currency:string,total:number|null,defaultPhase=""){
 const factor=10**digitsFor(currency);
 const units=(n:number)=>minorUnits(n,factor);
 const sum=rows.reduce((s,r)=>s+units(r.amount),0);
 const phases=new Set(rows.map(r=>r.phaseId??defaultPhase));
 return {sum:sum/factor,gap:total==null?null:(units(total)-sum)/factor,mixed:phases.size>1,phase:rows.length?(rows[0].phaseId??defaultPhase):defaultPhase};
}

export function receiptLimit(items:{notes?:string|null;currency:string;actualAmount:number|null}[],marker:string,currency:string,total:number,amounts:number[]){
 const scale=10**digitsFor(currency);
 const units=(n:number)=>minorUnits(n,scale);
 const linked=items.filter(i=>sameReceipt(i.notes,marker)&&i.currency===currency);
 const prior=linked.reduce((s,i)=>s+units(i.actualAmount??0),0);
 const added=amounts.reduce((s,n)=>s+units(n),0);
 return {prior:prior/scale,exceeds:linked.length>0&&total>0&&prior+added>units(total),remaining:Math.max(0,units(total)-prior)/scale};
}

import {normalize,type Bill} from "./bills.ts";
// Never put the merchant's invoice number into a shared expense note.
export async function receiptMarker(b:Pick<Bill,"id"|"vendor"|"ref"|"date"|"receipt"|"hash">,destination:string){
 const prefix="فاتورة · "+b.id;
 const ref=normalize(b.ref)||normalize(b.receipt||"");
 // بلا رقم مرجعي نعتمد بصمة الملف نفسه
 const source=ref&&normalize(b.vendor)&&b.date?[destination,normalize(b.vendor),b.date,ref]:b.hash?[destination,"file",b.hash]:null;
 if(!source)return prefix;
 const bytes=new TextEncoder().encode(JSON.stringify(source));
 const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
 return prefix+" #"+Array.from(hash.slice(0,12),v=>v.toString(16).padStart(2,"0")).join("");
}
export function sameReceipt(notes:string|null|undefined,marker:string){
 if(!notes)return false;
 const [id,key]=marker.split(" #");
 const [prior,priorKey]=notes.split(" #");
 return prior===id||!!key&&key===priorKey;
}
