import {minorUnits} from "./minorUnits.ts";
// الضريبة مو صنف: نطلعها من أسطر الفاتورة ونعرضها سطر لحالها تحت الإجمالي.
// دوال صافية بدون اتصال، تنفع للخادم والمتصفح والاختبارات.

const TAX=/(?:^|[^\p{L}])(?:vat|tax|gst)(?:[^\p{L}]|$)|ضريبة|الضريبة|ض\.\s*ق\.\s*م/iu;
const NOT_TAX=/(?:excl|incl|before|after|exempt|free|شامل|قبل|بعد|معف|بدون|رقم|سجل|(?:^|[^\p{L}])(?:no|number|id|reg|registration|summary)(?:[^\p{L}]|$))/iu;

/** هل السطر ضريبة وليس منتج؟ مثل «ضريبة القيمة المضافة 15%» أو «VAT» */
export function isTaxLine(text:string|null|undefined):boolean{
 const t=(text??"").trim();
 return !!t&&t.length<=60&&TAX.test(t)&&!NOT_TAX.test(t);
}

const digitsOf=(currency:string)=>currency==="JPY"?0:["KWD","BHD","OMR"].includes(currency)?3:2;

/**
 * يشيل أسطر الضريبة من المنتجات ويجمعها في حقل الضريبة.
 * لو القارئ أعطى ضريبة صريحة نعتمدها، ولا نضيف عليها أسطر الضريبة عشان ما تنحسب مرتين.
 */
export function splitTax<T extends {name:string;printed?:string;price?:string}>(products:T[],tax:number|null|undefined,currency="SAR"){
 const scale=10**digitsOf(currency);
 const kept:T[]=[];let found=0;
 for(const p of products){
  if(isTaxLine(p.name)||isTaxLine(p.printed)){found+=minorUnits(Number(p.price)||0,scale);continue}
  kept.push(p);
 }
 const given=typeof tax==="number"&&Number.isFinite(tax)&&tax>0?minorUnits(tax,scale):0;
 const cents=given||found;
 return {products:kept,tax:cents>0?cents/scale:null};
}

/**
 * يوزّع الضريبة على البنود المختارة بنسبة سعر كل بند، عشان مجموع البنود يساوي المدفوع.
 * base = مجموع كل أسطر الفاتورة قبل الضريبة. لو اخترت بعض البنود تاخذ نصيبها من الضريبة بس.
 */
export function spreadTax(amounts:number[],tax:number|null,base:number,currency="SAR"):number[]{
 const scale=10**digitsOf(currency);
 const units=amounts.map(a=>minorUnits(a,scale));
 const all=minorUnits(base,scale),t=tax?minorUnits(tax,scale):0;
 const chosen=units.reduce((s,u)=>s+u,0);
 if(!t||all<=0||chosen<=0)return amounts.map(a=>minorUnits(a,scale)/scale);
 const share=Math.round(t*Math.min(chosen,all)/all);
 const raw=units.map(u=>share*u/chosen);
 const floor=raw.map(Math.floor);
 let left=share-floor.reduce((s,f)=>s+f,0);
 const order=raw.map((r,i)=>[r-floor[i],i] as const).sort((a,b)=>b[0]-a[0]||a[1]-b[1]);
 for(const [,i] of order){if(left<=0)break;floor[i]++;left--}
 return units.map((u,i)=>(u+floor[i])/scale);
}

/**
 * يلقى مبلغ الضريبة في نص الفاتورة (قراءة الجهاز). يرجّع null لو ما وضح أو تعارضت الأرقام.
 */
export function taxFromLines(lines:string[]):number|null{
 const found:{rank:number;value:number}[]=[];
 for(const l of lines){
  if(l.length>90||!TAX.test(l)||NOT_TAX.test(l))continue;
  const clean=l.replace(/\d+(?:[.,٫]\d+)?\s*[%٪]/g," ");
  const nums=clean.match(/\d+(?:[.٫]\d{2,3})(?!\d)/g);
  const last=nums?.at(-1);
  if(!last)continue;
  const value=Number(last.replace("٫","."));
  if(!(value>0))continue;
  found.push({rank:/total|إجمالي|اجمالي|مجموع/i.test(l)?2:1,value});
 }
 const top=Math.max(0,...found.map(f=>f.rank));
 const values=new Set(found.filter(f=>f.rank===top).map(f=>f.value));
 return values.size===1?[...values][0]:null;
}

/**
 * هل أسعار البنود تشمل الضريبة؟ نقارن مجموع البنود بإجمالي الفاتورة:
 * - included: مجموع البنود = الإجمالي، فالضريبة داخلها ولا نضيفها مرة ثانية.
 * - excluded: مجموع البنود + الضريبة = الإجمالي، فنوزّع الضريبة على البنود.
 * - unknown: ما نقدر نحكم (لا إجمالي أو أرقام متعارضة). الافتراضي هنا عدم الإضافة.
 * نسمح بفرق هللة لكل بند بسبب التقريب.
 */
export function taxPlacement(base:number,tax:number|null,total:number|null,currency="SAR",lines=1):"included"|"excluded"|"unknown"{
 if(!tax||!(tax>0)||total==null||!(total>0)||!(base>0))return "unknown";
 const scale=10**digitsOf(currency);
 const b=minorUnits(base,scale),t=minorUnits(tax,scale),T=minorUnits(total,scale);
 const slack=Math.max(1,lines);
 if(Math.abs(b-T)<=slack)return "included";
 if(Math.abs(b+t-T)<=slack)return "excluded";
 return "unknown";
}

/**
 * أسعار البنود شاملة الضريبة كما في إجمالي الفاتورة (قرار المالك: الضريبة لا تُعدّل ولا تُلغى).
 * لو الإجمالي أكبر من مجموع الأسطر، يوزَّع الفرق (الضريبة) على البنود بنسبة سعر كل بند،
 * فيصير مجموع البنود = إجمالي الفاتورة بالضبط. لو الأسعار تشمل الضريبة أصلًا تبقى كما هي.
 * بدون إجمالي: تُوزَّع الضريبة المقروءة إن وجدت.
 */
export function inclusivePrices(prices:number[],total:number|null|undefined,tax:number|null|undefined,currency="SAR"):number[]{
 const scale=10**digitsOf(currency);
 const base=prices.reduce((s,p)=>s+minorUnits(p,scale),0)/scale;
 if(!(base>0))return prices;
 const T=total!=null&&total>0?minorUnits(total,scale):0, B=minorUnits(base,scale);
 const extra=T>0?(T>B?(T-B)/scale:0):(tax&&tax>0?tax:0);
 if(!(extra>0))return prices;
 // بعض الأسطر معفاة (0%): نوزّع الضريبة على الأسطر الخاضعة فقط لو قدرنا نعرفها
 const taxed=taxedLines(prices,extra,currency);
 if(!taxed)return spreadTax(prices,extra,base,currency);
 const sub=taxed.map(i=>prices[i]);
 const spread=spreadTax(sub,extra,sub.reduce((s,p)=>s+p,0),currency);
 const out=prices.map(p=>minorUnits(p,scale)/scale);
 taxed.forEach((i,k)=>{out[i]=spread[k]});
 return out;
}

/**
 * يحدد الأسطر الخاضعة للضريبة: مجموعة أسطر مجموعها × النسبة = الضريبة (15% ثم 5% ثم 10%).
 * يرجّع null لو كل الأسطر خاضعة أو ما اتضح (فنوزّع على الكل).
 */
export function taxedLines(prices:number[],tax:number,currency="SAR"):number[]|null{
 const n=prices.length;
 if(n<2||n>16||!(tax>0))return null;
 const scale=10**digitsOf(currency);
 const units=prices.map(p=>minorUnits(p,scale)),t=minorUnits(tax,scale);
 const all=units.reduce((s,u)=>s+u,0);
 for(const rate of [0.15,0.05,0.1]){
  const fits=(sum:number)=>Math.abs(Math.round(sum*rate)-t)<=n;
  if(fits(all))return null;
  let best:number[]|null=null;
  for(let mask=1;mask<(1<<n)-1;mask++){
   let sum=0;const idx:number[]=[];
   for(let i=0;i<n;i++)if(mask&(1<<i)){sum+=units[i];idx.push(i)}
   if(fits(sum)&&(!best||idx.length>best.length))best=idx;
  }
  if(best)return best;
 }
 return null;
}
