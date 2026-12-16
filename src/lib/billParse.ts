import {extractAmount,extractCurrency,extractDate,extractVendor} from "./parseExpense.ts";
import {toLatinDigits} from "./phone.ts";
import {expiry,localDay,type Product} from "./bills.ts";

export function parseBill(input:string,filename="",ocr=false){
 const text=toLatinDigits(input).normalize("NFKC").replace(/[\u200e\u200f\u202a-\u202e]/g,"").replace(/[ \t]+/g," ").slice(0,80000);
 const lines=text.split(/[\n\r]+/).map(x=>x.trim()).filter(Boolean);
 const jarir=/\bjarir\b|مكتبة\s*جرير/i.test(text);
 const candidate=extractVendor(text);
 const vendor=jarir?"مكتبة جرير":candidate&&!/\d{2}|[^\p{L}\p{N} .&'’-]|invoice|receipt|فاتورة|ضريبية|^PDF /iu.test(candidate)&&/[\p{L}]{3}/u.test(candidate)&&(!ocr||/merchant|seller|المتجر/i.test(text))?candidate:null;
 let date=extractDate(text.match(/(?:date|التاريخ)\s*[:：]?\s*(\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4})/i)?.[1]||text);
 let invoiceNumber=text.match(/(?:receipt|invoice|رقم\s*(?:الفاتورة|الإيصال))\s*(?:number|no\.?|#)?\s*[:：#]?\s*([a-z0-9/-]*\d[a-z0-9/-]*)/i)?.[1]||null;
 const barcode=jarir&&((filename.match(/^(\d{18})(?!\d)/)||text.match(/\b(\d{18})\b/))?.[1]);
 if(barcode){
  const day=extractDate("20"+barcode.slice(12,14)+"-"+barcode.slice(14,16)+"-"+barcode.slice(16));
  const store=text.match(/Store ID\s*:\s*(\d+)/i)?.[1],reg=text.match(/Register No\.?\s*:\s*(\d+)/i)?.[1];
  if(day&&store===barcode.slice(0,5)&&reg===barcode.slice(5,8)&&(!date||day===date)){
   date=day;invoiceNumber=barcode.slice(8,12);
  }
 }
 if(date&&date>localDay())date=null;
 if(ocr&&invoiceNumber&&!barcode&&/\d{10,}\.{2,}/.test(text)&&!text.split(/\n/).some(l=>/\d{10,}/.test(l)&&l.includes(invoiceNumber!)))invoiceNumber=null;
 const currency=extractCurrency(text);
 const totals:{rank:number;value:number}[]=[];
 lines.forEach((l,i)=>{
  if(/sub\s*total|المجموع الفرعي|unit price|discount|tax total|total tax|ضريبة/i.test(l))return;
  const rank=/total\s*paid|grand\s*total|amount\s*paid|المبلغ المدفوع|الإجمالي النهائي/i.test(l)?3:/الإجمالي|الاجمالي|total\s*due|amount due|المجموع/i.test(l)?2:/\btotal\b/i.test(l)?1:0;
  if(!rank)return;
  let tail=l.replace(/^.*(?:total\s*paid|grand\s*total|total\s*due|amount\s*paid|amount due|total|الإجمالي|الاجمالي|المجموع|المبلغ المدفوع)/i,"");
  if(!/\d/.test(tail))tail=lines.slice(i+1,i+4).find(v=>/^(?:[A-Z]{3} )?\d+(?:[.,٫٬]\d+)*(?: [A-Z]{3})?$/.test(v))||"";
  if(!tail||/[%:/]/.test(tail))return;
  const nums=tail.match(/\d+(?:[.,٫٬]\d+)*/g)||[];
  const last=nums.at(-1);
  if(!last||((ocr||nums.length>1)&&!/[.,٫]\d{2,3}$/.test(last)))return;
  const value=extractAmount("Total "+last+" "+(currency||""));
  if(value!==null)totals.push({rank,value});
 });
 const best=totals.sort((a,b)=>b.rank-a.rank)[0];
 const amount=best&&!totals.some(t=>t.rank===best.rank&&t.value!==best.value)?best.value:null;
 const products:Product[]=[];
 for(let i=0;i<lines.length&&products.length<80;i++){
  const l=lines[i];
  const name=l.match(/^(?:product|item|المنتج|اسم المنتج)\s*[:：]\s*(.{2,90})/i)?.[1]||
   (jarir?l.match(/^(?:\d+ )?((?:CABLE|ADAPTER|CHARGER|APPLE|SAMSUNG|LAPTOP|HEADSET|IPHONE|IPAD|MACBOOK|USB|MONITOR|PRINTER|KEYBOARD|MOUSE|BOOK|TABLET|WATCH)\b[^؀-ۿ]{2,85})/i)?.[1]:null);
  if(!name)continue;
  const detail=[l,...lines.slice(i+1,i+7)].join("\n").split(/\n(?=Product:|Item:|المنتج:|CABLE |ADAPTER |Total )/i)[0];
  const months=detail.match(/(?:ضمان|warranty)\s*[:：]?\s*(\d{1,2})\s*(?:شهر|month)/i)?.[1];
  const serial=ocr?"":detail.match(/(?:Serial\s*#|S\/N|الرقم التسلسلي)\s*[:：]?\s*([A-Z0-9-]{4,})/i)?.[1]||"";
  products.push({name:name.split(/\s+\d+\s+\d+[.٫]/)[0].trim(),serial,until:date&&months?expiry(date,+months):""});
 }
 return {vendor,date,amount,currency,invoiceNumber,products};
}
