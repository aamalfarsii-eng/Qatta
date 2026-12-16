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
