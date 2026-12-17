import {minorUnits} from "./minorUnits.ts";
// الكمية لكل صنف: سعر الصنف يبقى إجمالي السطر (الكمية × سعر الوحدة)، والكمية تنحفظ جنبه.
// دوال صافية بدون اتصال، تنفع للخادم والمتصفح والاختبارات.

const digitsOf=(currency:string)=>currency==="JPY"?0:["KWD","BHD","OMR"].includes(currency)?3:2;
const MAX=9999;

/** كمية صالحة (أكبر من صفر وحد أقصى ٩٩٩٩، ثلاث منازل عشرية) أو null */
export function cleanQty(v:unknown):number|null{
 const n=typeof v==="string"?Number(v.replace("٫",".").replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))):typeof v==="number"?v:NaN;
 if(!Number.isFinite(n)||n<=0||n>MAX)return null;
 return Math.round(n*1000)/1000;
}

/** للحفظ مع الصنف: نخزّن الكمية فقط إذا ما كانت ١ */
export function qtyField(v:unknown):string|undefined{
 const q=cleanQty(v);
 return q!=null&&q!==1?String(q):undefined;
}

/** كمية الصنف، والافتراضي ١ */
export function qtyOf(p:{qty?:string|number|null}):number{
 return cleanQty(p.qty)??1;
}

/** سعر الوحدة من إجمالي السطر */
export function unitPrice(total:number,qty:number,currency="SAR"):number{
 const scale=10**digitsOf(currency);
 return qty>0?Math.round(minorUnits(total,scale)/qty)/scale:total;
}

/** لما تتغير الكمية: نثبّت سعر الوحدة ونحسب إجمالي السطر من جديد */
export function rescale(total:number,from:number,to:number,currency="SAR"):number{
 const scale=10**digitsOf(currency);
 if(!(from>0)||!(to>0))return total;
 return Math.round(minorUnits(total,scale)*to/from)/scale;
}

/** اسم البند في الحدث مع الكمية لو أكثر من ١، مثل «بيبسي ×3» */
export function withQty(title:string,qty:number):string{
 return qty!==1?`${title} ×${qty}`:title;
}

/** كمية مطبوعة في سطر الفاتورة: «Pepsi 3 2.00 6.00» أو «الكمية: 3» أو «3 x Pepsi» */
export function qtyFromLine(line:string,detail=""):number|null{
 const row=line.match(/^.{3,85}?\s+(\d{1,3})\s+\d+[.٫]\d{2}(?:\s+\d+[.٫]\d{2})+/);
 if(row)return cleanQty(row[1]);
 const label=(line+"\n"+detail).match(/(?:qty|quantity|الكمية|كمية|العدد)\s*[:：]?\s*(\d{1,4}(?:[.٫]\d{1,3})?)/i);
 if(label)return cleanQty(label[1]);
 const times=line.match(/^\s*(\d{1,3})\s*[x×]\s+\p{L}/iu)||line.match(/\p{L}.*\s[x×]\s?(\d{1,3})\s*$/iu);
 return times?cleanQty(times[1]):null;
}
