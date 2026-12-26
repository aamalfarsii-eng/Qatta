import {itemPlannedBase,itemActualBase,money,toBase} from "./accounting.ts";
import type {EventBundle,ExpenseItem} from "../types/budget.ts";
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
/** رقم المستخلص في عنوان بند الدفعة، بالعربي أو الإنجليزي (العنوان يُحفظ بلغة من أضافه) */
export function claimNumberIn(title:string):number|null{
 const m=title.match(/(?:مستخلص رقم|Progress claim #?)\s*(\d+)/i);
 return m?Number(m[1]):null;
}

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
 // دفعة مستخلص سابق أُضيفت ولم تُسدد بعد تُخصم مثل المدفوع، حتى لا يُطالب بها مرتين
 const certified=(i:ExpenseItem)=>{const paid=itemActualBase(i,cur)??0;return claimNumberIn(i.title)!=null&&i.status!=="paid"?Math.max(paid,itemPlannedBase(i,cur)):paid};
 const rows:ClaimRow[]=keys.map(k=>{
  const linked=items.filter(i=>(i.phaseId??"")===k);
  const planned=round(linked.reduce((n,i)=>n+itemPlannedBase(i,cur),0));
  const paid=round(linked.reduce((n,i)=>n+certified(i),0));
  const percent=Math.min(100,Math.max(0,percents[k]??0));
  return {phaseId:k||null,title:(b.event.phases??[]).find(p=>p.id===k)?.title??"",planned,percent,earned:round(planned*percent/100),paid};
 });
 const earned=round(rows.reduce((s,r)=>s+r.earned,0));
 const retention=round(earned*Math.min(100,Math.max(0,retentionPercent))/100);
 const paid=round(rows.reduce((s,r)=>s+r.paid,0));
 const net=round(earned-retention-paid);
 return {rows,earned,retention,paid,net};
}

/**
 * دفعات المستخلص المعتمد: سطر لكل مرحلة لها مستحق، ومبلغه يُنقل من مخطط بنود العقد في المرحلة نفسها.
 * بدون النقل تُحسب قيمة العمل مرتين في الميزانية: مرة في بند المرحلة ومرة في دفعة المستخلص.
 */
export function claimPayments(b:EventBundle,c:Agreement,claim:{rows:ClaimRow[];retentionPercent:number;net:number}){
 const cur=b.event.baseCurrency;
 const {toCents,fromCents}=money(cur);
 const keep=1-Math.min(100,Math.max(0,claim.retentionPercent))/100;
 const due=claim.rows.map(r=>({row:r,units:Math.max(0,toCents(r.earned*keep)-toCents(r.paid))})).filter(x=>x.units>0);
 const sum=due.reduce((n,x)=>n+x.units,0),net=toCents(claim.net);
 if(!sum||net<=0)return {items:b.items,payments:[] as {phaseId:string|null;title:string;amount:number}[]};
 // مرحلة مدفوع فيها زيادة تُنقص صافي المستخلص، فيُوزّع الصافي على المستحق بالتناسب والباقي على الأخير
 let left=net;
 const payments=due.map((x,i)=>{const units=i===due.length-1?left:Math.round(net*x.units/sum);left-=units;return {phaseId:x.row.phaseId,title:x.row.title,amount:fromCents(units)}}).filter(p=>p.amount>0);
 const items=b.items.slice();
 for(const p of payments){
  let need=toCents(p.amount);
  items.forEach((i,k)=>{
   if(need<=0||i.contractId!==c.id||(i.phaseId??null)!==p.phaseId||i.status==="paid"||claimNumberIn(i.title)!=null)return;
   const planned=toCents(itemPlannedBase(i,cur));
   const take=Math.min(need,Math.max(0,planned-toCents(itemActualBase(i,cur)??0)));
   if(!take)return;
   need-=take;
   items[k]={...i,plannedAmount:take===planned?0:toBase(i.plannedAmount*(planned-take)/planned,1,i.currency),updatedAt:new Date().toISOString()};
  });
 }
 return {items,payments};
}

/** المستخلص المحفوظ بنسبه هو، محسوبًا على مدفوعات العقد الآن. يكشف مسودة قديمة أو مبلغًا غُطّي بعد رفعها */
export function claimNow(b:EventBundle,c:Agreement,claim:{rows:ClaimRow[];retentionPercent:number}){
 return progressClaim(b,c,Object.fromEntries(claim.rows.map(r=>[r.phaseId??"",r.percent])),claim.retentionPercent);
}
