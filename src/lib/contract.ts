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
