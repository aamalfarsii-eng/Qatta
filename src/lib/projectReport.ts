import type {EventBundle,ExpenseItem} from "../types/budget.ts";
import {itemActualBase,itemPlannedBase,toBase,computeTotals} from "./accounting.ts";
import {phaseProgress,today,isOverdue} from "./project.ts";

export function projectReport(b:EventBundle, day=today()){
  const phases=b.event.phases??[],tasks=b.tasks??[],currency=b.event.baseCurrency;
  const round=(n:number)=>toBase(n,1,currency);
  const phaseIds=new Set(phases.map(p=>p.id));
  const phaseItems=new Map<string,ExpenseItem[]>(), vendors=new Map<string,ExpenseItem[]>();
  const group=(map:Map<string,ExpenseItem[]>,key:string,item:ExpenseItem)=>{
    if(!map.has(key))map.set(key,[]);
    map.get(key)!.push(item);
  };
  const planned=(i:ExpenseItem)=>itemPlannedBase(i,currency);
  const spent=(i:ExpenseItem)=>itemActualBase(i,currency)??0;
  const due=(i:ExpenseItem)=>i.status==="paid"?0:Math.max(0,round(planned(i)-spent(i)));
  for(const i of b.items){
    group(phaseItems,i.phaseId&&phaseIds.has(i.phaseId)?i.phaseId:"",i);
    group(vendors,vendorKey(i.vendor),i);
  }
  const sum=(items:ExpenseItem[],get:(i:ExpenseItem)=>number)=>round(items.reduce((n,i)=>n+get(i),0));
  const amounts=(items:ExpenseItem[])=>({planned:sum(items,planned),spent:sum(items,spent),due:sum(items,due)});
  const timeline=phases.map(p=>({
    ...p,...amounts(phaseItems.get(p.id)??[]),
    progress:Math.round(100*phaseProgress(p,tasks)),
    late:!!p.endDate&&p.endDate<day&&p.status!=="done",
  })).sort((a,b)=>(a.startDate||a.endDate||"9999").localeCompare(b.startDate||b.endDate||"9999","en",{ignorePunctuation:false}));
  const payments=b.items.filter(i=>due(i)>0).sort((a,b)=>(a.dueDate||"9999").localeCompare(b.dueDate||"9999"));
  const latePayments=payments.filter(i=>i.dueDate&&i.dueDate<day);
  const totals=computeTotals(b);
  const forecast=round(totals.actualTotal+sum(payments,due));
  const gap=round(forecast-totals.plannedWithContingency);
  const lateTasks=tasks.filter(t=>isOverdue(t,day)).sort((a,b)=>a.dueDate!.localeCompare(b.dueDate!));
  const review=tasks.filter(t=>t.status==="review");
  return {day,timeline,lateTasks,review,payments,latePayments,due,spent,forecast,gap,totals,
    remaining:sum(payments,due),lateAmount:sum(latePayments,due),
    unassigned:phaseItems.has("")?amounts(phaseItems.get("")!):null,
    vendors:Array.from(vendors,([,items])=>({name:displayVendor(items),items,...amounts(items)})).sort((a,b)=>b.due-a.due)
  };
}

/** مفتاح موحّد للجهة: «مؤسسة  البناء» و«موسسة البناء» و«مؤسسة البناء » جهة واحدة */
export function vendorKey(name:string|null|undefined):string{
  return (name??"").trim().replace(/\s+/g," ").toLowerCase()
    .replace(/[أإآٱ]/g,"ا").replace(/ؤ/g,"و").replace(/ئ/g,"ي").replace(/ى/g,"ي").replace(/ة/g,"ه").replace(/[\u064B-\u0652\u0640]/g,"");
}

/** الاسم الأكثر استخدامًا للجهة يُعرض بدل المفتاح */
function displayVendor(items:ExpenseItem[]):string{
  const count=new Map<string,number>();
  for(const i of items){const n=(i.vendor??"").trim().replace(/\s+/g," ");count.set(n,(count.get(n)??0)+1)}
  return [...count].sort((a,b)=>b[1]-a[1])[0]?.[0]??"";
}

/** صحة المشروع: الإنجاز مقابل الصرف، والباقي من الميزانية بعد الدفعة القادمة */
export function projectHealth(progress: number, r: Pick<ReturnType<typeof projectReport>, "totals" | "payments" | "due" | "day">) {
  const budget = r.totals.plannedWithContingency;
  const spentPct = budget > 0 ? (r.totals.actualTotal / budget) * 100 : 0;
  const donePct = progress * 100;
  const gap = Math.round((spentPct - donePct) * 10) / 10;
  const next = r.payments.find((i) => !i.dueDate || i.dueDate >= r.day) ?? r.payments[0] ?? null;
  const nextAmount = next ? r.due(next) : 0;
  const left = budget - r.totals.actualTotal;
  return {
    donePct: Math.round(donePct * 10) / 10,
    spentPct: Math.round(spentPct * 10) / 10,
    gap,
    /** balanced: الفرق ١٠ نقاط أو أقل */
    tone: (Math.abs(gap) <= 10 ? "balanced" : gap > 0 ? "spend-ahead" : "work-ahead") as "balanced" | "spend-ahead" | "work-ahead",
    next,
    nextAmount,
    afterNext: budget > 0 ? Math.round((left - nextAmount) * 100) / 100 : null,
  };
}
