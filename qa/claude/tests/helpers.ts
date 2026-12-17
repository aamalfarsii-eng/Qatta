// بيانات تجريبية فقط: أسماء وأرقام وهمية، لا اتصال بأي خدمة.
import type {EventBundle,ExpenseItem,Participant} from "../../../src/types/budget.ts";
let n=0;
export const person=(id:string,weight=1,extra:Partial<Participant>={}):Participant=>({id,eventId:"ev-test",profileId:null,displayName:"مشارك "+id,phoneNormalized:null,weight,createdAt:"2026-01-01T00:00:00Z",...extra});
export const item=(p:Partial<ExpenseItem>&{actualAmount:number|null}):ExpenseItem=>({id:"it-"+(++n),eventId:"ev-test",title:"بند تجريبي",vendor:null,categoryKey:"food",status:"paid",currency:"SAR",exchangeRate:1,plannedAmount:p.actualAmount??0,paidByParticipantId:null,dueDate:null,excludedParticipantIds:[],notes:null,createdAt:"2026-01-01T00:00:00Z",updatedAt:"2026-01-01T00:00:00Z",...p});
export const bundle=(base:string,participants:Participant[],items:ExpenseItem[],extra:Partial<EventBundle>={}):EventBundle=>({event:{id:"ev-test",ownerId:"owner-test",name:"حدث تجريبي",type:"trip",baseCurrency:base,startDate:null,endDate:null,budgetMode:"bottom_up",totalBudget:0,contingencyPercent:0,shareToken:"t",sharePermission:"view",createdAt:"2026-01-01T00:00:00Z",updatedAt:"2026-01-01T00:00:00Z"} as any,participants,categories:[],items,settlements:[],...extra});
// مولد أعداد عشوائية ثابت البذرة حتى تتكرر النتائج
export function rng(seed=42){return()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff}}
