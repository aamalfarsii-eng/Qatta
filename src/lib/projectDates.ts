import type {ProjectPhase} from "../types/budget.ts";
function day(s?:string|null){
 if(!s||!/^\d{4}-\d\d-\d\d$/.test(s))return NaN;
 const t=Date.parse(s+"T00:00:00Z");
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?t/86400000:NaN;
}
export function projectDates<T extends ProjectPhase>(phases:T[],today:string){
 const good=phases.filter(p=>day(p.startDate)<=day(p.endDate)).sort((a,b)=>day(a.startDate)-day(b.startDate));
 if(!good.length)return null;
 const first=day(good[0].startDate),last=Math.max(...good.map(p=>day(p.endDate))),span=last-first+1;
 const now=day(today);
 return {start:good[0].startDate,end:new Date(last*86400000).toISOString().slice(0,10),
 marker:now>=first&&now<=last?100*(now-first+.5)/span:null,
 rows:good.map(p=>({...p,offset:100*(day(p.startDate)-first)/span,width:100*(day(p.endDate)-day(p.startDate)+1)/span}))};
}
