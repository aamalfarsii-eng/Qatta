import { money } from "./accounting.ts";

/** مبلغ تم استلامه فعلًا، بعد التحويلات والمصروفات المدفوعة. نحجز الباقي فقط. */
export function spendingPreview(balance:number, fixedDue:number, savingDue:number, days:number, purchase:number, currency:string) {
  const {sum, toCents, fromCents} = money(currency);
  const available = sum([balance,-fixedDue,-savingDue]);
  const after = sum([available,-purchase]);
  const daily = fromCents(Math.floor(Math.max(0,toCents(after))/Math.max(1,Math.trunc(days))));
  return {available, after, daily};
}

export function daysToPayday(day:number, daysThisMonth:number, daysNextMonth:number, payday:number | null) {
  if(!payday) return daysThisMonth-day+1;
  const due = Math.min(payday,daysThisMonth);
  return due > day ? due-day : daysThisMonth-day+Math.min(payday,daysNextMonth);
}
