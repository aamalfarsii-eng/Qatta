import {itemPlannedBase,itemActualBase,toBase} from "./accounting.ts";
import type {EventBundle} from "../types/budget.ts";
export type Agreement={id:string;title:string;contractor?:string|null;amount:number|null;phase:string|null};
export function contractTotals(b:EventBundle,c:Agreement){
 const currency=b.event.baseCurrency;
 const items=b.items.filter(i=>i.contractId===c.id);
 const round=(n:number)=>toBase(n,1,currency);
 const planned=round(items.reduce((s,i)=>s+itemPlannedBase(i,currency),0));
 const paid=round(items.reduce((s,i)=>s+(itemActualBase(i,currency)??0),0));
 return {items,planned,paid,unallocated:c.amount==null?null:round(c.amount-planned),balance:c.amount==null?null:round(c.amount-paid)};
}

import {phaseProgress} from "./project.ts";

/** Compare linked instalments with completed tasks. Never infer a payable amount. */
export function contractProgress(b:EventBundle,c:Agreement){
 const {items}=contractTotals(b,c);
 const cur=b.event.baseCurrency;
 return (b.event.phases??[]).flatMap(phase=>{
  const linked=items.filter(i=>i.phaseId===phase.id);
  if(!linked.length)return [];
  const planned=toBase(linked.reduce((n,i)=>n+itemPlannedBase(i,cur),0),1,cur);
  const paid=toBase(linked.reduce((n,i)=>n+(itemActualBase(i,cur)??0),0),1,cur);
  const tasks=b.tasks??[];
  const measured=tasks.some(t=>t.phaseId===phase.id)||phase.status==="done";
  const progress=measured?Math.round(100*phaseProgress(phase,tasks)):null;
  const paidPercent=planned>0?Math.round(100*paid/planned):null;
  return [{phase,progress,paidPercent,planned,paid,over:paid>planned}];
 });
}

/** قيمة العقد بعد أوامر التغيير (الأعمال الإضافية المسجلة لنفس المقاول بمبلغ) */
export function withChanges(c:Agreement,changes:{amount:number|null}[]):Agreement{
 if(c.amount==null)return c;
 return {...c,amount:c.amount+changes.reduce((s,x)=>s+(x.amount??0),0)};
}

export type ClaimRow={phaseId:string|null;title:string;planned:number;percent:number;earned:number;paid:number};
/**
 * مستخلص (مطالبة دفعة) للمراجعة: لكل مرحلة في العقد نسبة الإنجاز المعتمدة (يدخلها المستخدم،
 * والافتراضي إنجاز المهام)، فالمستحق = المخطط × النسبة، ثم يُخصم المحتجز (ضمان حسن التنفيذ) والمدفوع.
 * النتيجة اقتراح يراجعه صاحب المشروع، لا دفعة تُسجَّل تلقائيًا.
 */
export function progressClaim(b:EventBundle,c:Agreement,percents:Record<string,number>,retentionPercent:number){
 const cur=b.event.baseCurrency;
 const round=(n:number)=>toBase(n,1,cur);
 const {items}=contractTotals(b,c);
 const keys=[...new Set(items.map(i=>i.phaseId??""))];
 const rows:ClaimRow[]=keys.map(k=>{
  const linked=items.filter(i=>(i.phaseId??"")===k);
  const planned=round(linked.reduce((n,i)=>n+itemPlannedBase(i,cur),0));
  const paid=round(linked.reduce((n,i)=>n+(itemActualBase(i,cur)??0),0));
  const percent=Math.min(100,Math.max(0,percents[k]??0));
  return {phaseId:k||null,title:(b.event.phases??[]).find(p=>p.id===k)?.title??"",planned,percent,earned:round(planned*percent/100),paid};
 });
 const earned=round(rows.reduce((s,r)=>s+r.earned,0));
 const retention=round(earned*Math.min(100,Math.max(0,retentionPercent))/100);
 const paid=round(rows.reduce((s,r)=>s+r.paid,0));
 const net=round(earned-retention-paid);
 return {rows,earned,retention,paid,net};
}
