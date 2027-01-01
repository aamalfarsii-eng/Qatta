import {extractAmount,extractCurrency,extractDate,extractVendor} from "./parseExpense.ts";
import {toLatinDigits} from "./phone.ts";
import {expiry,localDay,type Product} from "./bills.ts";
import {qtyField,qtyFromLine} from "./quantity.ts";
import {isTaxLine,taxFromLines} from "./receiptTax.ts";

// Some PDFs expose font glyph IDs instead of Unicode. Do not guess their mapping.
export function unreadableLine(value:string){
 for(const c of value){
  const code=c.charCodeAt(0);
  if(code===0xfffd||(code<32&&code!==9&&code!==10&&code!==13))return true;
 }
 return false;
}

export function parseBill(input:string,filename="",ocr=false){
 const text=toLatinDigits(input.slice(0,80000).split(/\r?\n/).filter(line=>!unreadableLine(line)).join("\n")).normalize("NFKC").replace(/[\u200e\u200f\u202a-\u202e]/g,"").replace(/[ \t]+/g," ").slice(0,80000);
 const body=text.split(/(?:Terms and Conditions|الشروط والأحكام|شروط وأحكام|Thank you for shopping)/i)[0];
 const lines=body.split(/[\n\r]+/).map(x=>x.trim()
  .replace(/^(\d{1,3}\s+\d+[.٫]\d{2}(?:\s+\d+[.٫]\d{2})+)\s+([ء-ي][ء-ي\s]{2,84})$/, "$2 $1")
  .replace(/^(\d+(?:[.,٫٬]\d+)*)\s*(?:ر\.?س\.?|SAR)?\s*[:：]?\s*((?:الإجمالي|الاجمالي|المجموع)(?: النهائي)?)\s*$/i,"$2 $1")
 ).filter(Boolean);
 const jarir=/\bjarir\b|مكتبة\s*جرير/i.test(text);
 const storeLine=!ocr&&/^[a-z][a-z &’'.-]{1,45} (?:store|market|supermarket|pharmacy|bakery|shop)(?: [a-z]{2,20}){0,2}$/i.test(lines[0]||"")&&!/invoice|receipt|welcome|thank you|visit/i.test(lines[0]);
 const candidate=storeLine?lines[0]:extractVendor(text);
 const header=lines.slice(0,2).find(l=>/^(?:مطعم|مؤسسة|شركة|مكتبة|صيدلية|مخبز|متجر|أسواق|مقهى)\s+[ء-ي][ء-ي\s]{2,55}$/.test(l)&&!/فاتورة|ضريبة|إجمالي/.test(l));
 // اسم المنشأة في السطر الذي يسبق رقمها الضريبي مباشرة
 const taxAt=lines.slice(0,30).findIndex(l=>/^الرقم الضريبي/.test(l));
 const above=taxAt>0?lines[taxAt-1].replace(/\s*[()].*$/,"").trim():"";
 const legal=/^(?:شركة|مؤسسة|مطعم|متجر|أسواق)\s+[ء-ي][ء-ي\s]{2,55}$/.test(above)?above:"";
 const vendor=jarir?"مكتبة جرير":header?header:legal?legal:candidate&&!/\d{2}|[^\p{L}\p{N} .&'’-]|invoice|receipt|فاتورة|ضريبية|^PDF /iu.test(candidate)&&/[\p{L}]{3}/u.test(candidate)&&(!ocr||/merchant|seller|المتجر/i.test(text))?candidate:null;
 let date=extractDate(text.match(/(?:date|التاريخ)\s*[:：]?\s*(\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4})/i)?.[1]||text);
 let invoiceNumber=text.match(/(?:receipt|invoice|رقم\s*(?:الفاتورة|الإيصال))\s*(?:number|no\.?|#)?\s*[:：#]?\s*([a-z0-9/-]*\d[a-z0-9/-]*)/i)?.[1]||(ocr?null:text.match(/^فاتورة ضريبية(?: مبسطة)?\s*#?\s*(\d{4,12})\s*#?$/m)?.[1])||null; // في الصورة قد تُقرأ علامة # رقمًا زائدًا، فلا نعتمدها
 const barcode=jarir?(text.match(/\b\d{18}\b/)?.[0]||filename.match(/^(\d{18})(?!\d)/)?.[1]):null;
 if(date&&date>localDay())date=null;
 if(jarir){
  const ref=invoiceNumber;
  invoiceNumber=null;
  if(barcode){
   const day=extractDate("20"+barcode.slice(12,14)+"-"+barcode.slice(14,16)+"-"+barcode.slice(16));
   const store=text.match(/Store ID\s*:\s*(\d+)/i)?.[1],reg=text.match(/Register No\.?\s*:\s*(\d+)/i)?.[1];
   if(day&&day<=localDay()&&(!date||day===date)&&(!store||store===barcode.slice(0,5))&&(!reg||reg===barcode.slice(5,8))&&(day===date||ref===barcode.slice(8,12)||!!(store&&reg))){
    date=day;invoiceNumber=barcode;
   }
  }
 }
 const currency=extractCurrency(text);
 const totals:{rank:number;value:number}[]=[];
 lines.forEach((l,i)=>{
  if(l.length>190||/^\d+[.)]\s/.test(l))return;
  if(/sub\s*total|المجموع الفرعي|unit price|discount|tax total|total tax/i.test(l))return;
  if(/ضريبة/.test(l)&&!/(?:الإجمالي|الاجمالي|المجموع)\s+شامل(?:ة)?\s+الضريبة/.test(l))return;
  const rank=/total\s*paid|grand\s*total|amount\s*paid|المبلغ المدفوع|الإجمالي النهائي/i.test(l)?3:/الإجمالي|الاجمالي|total\s*due|amount due|المجموع/i.test(l)?2:/\btotal\b/i.test(l)?1:0;
  if(!rank)return;
  let tail=l.replace(/^.*(?:total\s*paid|grand\s*total|total\s*due|amount\s*paid|amount due|total|الإجمالي|الاجمالي|المجموع|المبلغ المدفوع)/i,"");
  tail=tail.replace(/^\s*[:：]\s*/,"");
  if(!/\d/.test(tail))tail=lines.slice(i+1,i+4).find(v=>/^(?:[A-Z]{3} ?|[$€£﷼] ?)?\d+(?:[.,٫٬]\d+)*(?: ?[A-Z]{3}| ?ر\.? ?س\.?| ?﷼)?$/.test(v))||"";
  if(!tail||/[%:/]/.test(tail))return;
  tail=tail.replace(/(\d)\s*[.٫]\s*(\d{2})(?!\d)/g,"$1.$2");
  if(ocr&&rank===3)tail=tail.replace(/^(\d{1,6}) (\d{2})$/,"$1.$2");
  const nums=tail.match(/\d+(?:[.,٫٬]\d+)*/g)||[];
  const last=nums.at(-1);
  if(!last||((ocr||nums.length>1)&&!/[.,٫]\d{2,3}$/.test(last)))return;
  const value=extractAmount("Total "+last+" "+(currency||""));
  if(value!==null)totals.push({rank,value});
 });
 const best=totals.sort((a,b)=>b.rank-a.rank)[0];
 let amount=best&&!totals.some(t=>t.rank===best.rank&&t.value!==best.value)?best.value:null;
 if(ocr&&jarir&&!amount){
  const start=lines.findIndex(l=>/VAT Summary/i.test(l));
  if(start>=0){
   const cents=lines.slice(start,start+42).flatMap(l=>{
    const m=l.match(/^(\d{1,7})[. ](\d{2})$/);
    return m?[Number(m[1])*100+Number(m[2])]:[];
   }).filter(x=>x>0);
   const confirmed=new Set<number>();
   for(let i=0;i+1<cents.length;i++){
    const net=cents[i],tax=cents[i+1],sum=net+tax;
    if(tax<net&&cents.filter(v=>v===sum).length>=2)confirmed.add(sum);
   }
   if(confirmed.size===1)amount=Array.from(confirmed)[0]/100;
  }
 }
 const products:Product[]=[];
 const productName=(l:string)=>{
  if(/\btotal\b|الاجمالي|الإجمالي/i.test(l))return "";
  if(isTaxLine(l.replace(/[\d.,٫%٪:()\s]+$/,"")))return "";
  if(/^(total|vat|tax|discount|subtotal|change|payment|amount|الإجمالي|المجموع|الضريبة|ضمان|warranty|serial|رقم)/i.test(l))return "";
  const row=l.match(/^(.{3,85}?)\s+\d{1,3}\s+\d+[.٫]\d{2}(?:\s+\d+[.٫]\d{2})+/);
  if(row&&/\p{L}{2}/u.test(row[1]))return row[1];
  return l.match(/^(?:product|item|المنتج|اسم المنتج)\s*[:：]\s*(.{2,90})/i)?.[1]||
   (jarir?l.match(/^(?:\d+ )?((?:CABLE|ADAPTER|CHARGER|APPLE|SAMSUNG|LAPTOP|HEADSET|IPHONE|IPAD|MACBOOK|USB|MONITOR|PRINTER|KEYBOARD|MOUSE|BOOK|TABLET|WATCH)\b[^؀-ۿ]{2,85})/i)?.[1]:"");
 };
 for(let i=0;i<lines.length&&products.length<80;i++){
  const l=lines[i];
  const name=productName(l);
  if(!name)continue;
  let detail=l;
  for(const line of lines.slice(i+1,i+7)){
   if(productName(line)||/^(?:Total|VAT|الإجمالي|Payment)/i.test(line))break;
   detail+="\n"+line;
  }
  const end=detail.match(/(?:warranty (?:until|expires?|end)|انتهاء الضمان)\s*[:：]?\s*(\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4})/i)?.[1];
  const months=detail.match(/(?:^|\s)(\d{1,2})\s*شهر(?:اً|ًا|ا)?\s*[-–]?\s*ضمان/)?.[1]||detail.match(/(?:الضمان|ضمان|warranty)\s*[:：]?\s*(\d{1,2})\s*(?:شهر|month)/i)?.[1]||detail.match(/(\d{1,2})[- ]*months? warranty/i)?.[1];
  const years=detail.match(/(?:الضمان|ضمان|warranty)\s*[:：]?\s*(\d{1,2})\s*(?:سنة|سنوات|year)/i)?.[1];
  const duration=months?+months:years?+years*12:0;
  const sku=jarir?detail.match(/(?:^|\n)(\d{2}-[A-Z0-9]{4,})\b/i)?.[1]:"";
  const price=l.match(/\s+\d{1,3}\s+\d+\.\d{2}(?:\s+\d+\.\d{2})*\s+(\d+\.\d{2})(?:\s+[A-Z])?$/i)?.[1];
  const serial=ocr||/Serial\s*#\s*[\w-]+\dشهر|Serial\s*#\s*[\w-]+\d\s+شهر/i.test(detail)?"":detail.match(/(?:Serial\s*#|S\/N|الرقم التسلسلي)\s*[:：]?\s*([A-Z0-9-]{4,})/i)?.[1]||"";
  products.push({sku,price,qty:qtyField(qtyFromLine(l,detail.split("\n").slice(1).join("\n"))),name:name.split(/\s+\d+\s+\d+[.٫]/)[0].trim(),serial,until:end?extractDate(end)||"":date&&duration?expiry(date,duration):""});
 }
 const tax=taxFromLines(lines);
 // إيصال بسيط «اسم ثم سعر»: نعتمد أسطره فقط إذا ساوى مجموعها الإجمالي المطبوع بالضبط، وإلا نتركها فارغة
 if(!products.length&&amount!=null){
  const simple=lines.flatMap(l=>{
   const m=l.match(/^(?!\d+$)(.{2,60}?)\s+(\d{1,6}[.٫]\d{2,3})(?:\s*(?:SAR|SR|ر\.?\s?س\.?))?$/i);
   return m&&/\p{L}{2}/u.test(m[1])&&!isTaxLine(m[1])&&!/total|subtotal|cash|change|card|visa|mada|paid|balance|discount|rounding|vat|الإجمالي|الاجمالي|إجمالي|المجموع|الباقي|المدفوع|نقد|بطاقة|مدى|خصم|ضريبة/i.test(m[1])?[{name:m[1].replace(/\s*[:：.]+$/,"").trim(),price:m[2].replace("٫",".")}]:[];
  });
  const sum=Math.round(simple.reduce((a,x)=>a+Number(x.price),0)*1000);
  if(simple.length&&simple.length<=80&&[amount,...(tax!=null?[amount-tax]:[])].some(t=>Math.round(t*1000)===sum))
   for(const x of simple)products.push({sku:"",price:x.price,qty:qtyField(qtyFromLine(x.name,"")),name:x.name,serial:"",until:""});
 }
 const receipt=jarir&&!ocr?text.match(/Receipt No\.?\s*:\s*(\d+)\b/i)?.[1]:"";
 return {vendor,date,amount,currency,invoiceNumber,receipt,products,tax:amount!=null&&tax!=null&&tax<amount?tax:null};
}
