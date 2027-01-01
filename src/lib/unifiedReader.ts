import {ask} from "./dialog";
import {digitsFor} from "./receiptReview";
import {parseBill} from "./billParse";
import {expiry,type Product} from "./bills";
import {readBill} from "./billReader";
import {getSupabase} from "./supabase";
import {splitTax} from "./receiptTax";
import {qtyField} from "./quantity";
import {langHeaders} from "./i18n";
import {tellSpent} from "./points";

export async function combine(files:File[]){
 if(files.length===1)return files[0];
 if(!files.length||files.length>5||files.some(f=>!f.type.startsWith("image/")||f.size>10485760))throw Error();
 const dims=[];
 for(const f of files){const b=await createImageBitmap(f);dims.push(b.height/b.width);b.close()}
 const ratio=dims.reduce((a,b)=>a+b,0);
 const c=document.createElement("canvas");c.width=Math.floor(Math.min(1600,8000/ratio,Math.sqrt(10000000/ratio)));c.height=Math.ceil(c.width*ratio);
 const ctx=c.getContext("2d")!;ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);
 let y=0;
 for(const [i,f] of files.entries()){
  const b=await createImageBitmap(f);
  ctx.drawImage(b,0,y,c.width,c.width*dims[i]);b.close();y+=c.width*dims[i];
 }
 const blob=await new Promise<Blob|null>(r=>c.toBlob(r,"image/jpeg",.89));
 if(!blob)throw Error();
 return new File([blob],"receipt.jpg",{type:"image/jpeg"});
}
// نفس الشكل من الجهاز أو من الذكاء الاصطناعي: الضريبة حقل لحاله، وما تدخل في الأصناف
function clean<T extends {products:Product[];tax?:number|null;currency?:string|null}>(r:T):T{
 const split=splitTax(r.products,r.tax,r.currency||"SAR");
 return {...r,products:split.products,tax:split.tax};
}
/** يقرأ الفاتورة، وإذا فيها رمز QR ضريبي سعودي يعتمد منه اسم المتجر والتاريخ والإجمالي لأنها أدق من قراءة الصورة */
export async function unifiedReader(file:Blob,name:string,report:(s:string)=>void){
 const qr=await import("./zatcaQr").then(m=>m.readZatcaQr(file)).catch(()=>null);
 const out=await readAll(file,name,report);
 if(!qr)return out;
 const r=out.r as typeof out.r&{vendor?:string|null;date?:string|null;amount?:number|null;currency?:string|null};
 return {...out,r:{...r,vendor:r.vendor||qr.seller,date:qr.date||r.date,amount:qr.total,currency:r.currency||"SAR"},info:out.info+" · الإجمالي والتاريخ من رمز QR الضريبي"};
}
async function readAll(file:Blob,name:string,report:(s:string)=>void){
 const start=performance.now();
 const fast=clean(await readBill(file,name,report).catch(()=>parseBill("",name)));
 const unitFast=10**digitsFor(fast.currency||"SAR");
 const sum=fast.products.reduce((a,p)=>a+Number(p.price),0)+(fast.tax||0);
 if(fast.vendor&&fast.date&&fast.currency&&fast.amount&&fast.products.length&&Math.abs(sum-fast.amount)<.5/unitFast)return {r:fast,info:"قراءة مباشرة خلال "+((performance.now()-start)/1000).toFixed(1)+" ث"};
 const token=(await getSupabase()?.auth.getSession().catch(()=>null))?.data.session?.access_token;
 let info=file.size>=4200000?"الملف كبير للقارئ الذكي، استُخدمت قراءة الجهاز":"قراءة على الجهاز";
 let limited=false,short="";
 if(token && file.size<4200000 && navigator.onLine && await ask(
  "القراءة المحلية غير مكتملة. هل ترسل ملف الفاتورة إلى خادم حِسبة وClaude لاستخراج البيانات؟ قد تُخصم نقاط حسب حسابك.",
  {ok:"إرسال للقراءة",cancel:"متابعة على الجهاز"}
 )){
  try{
   report("نقرأ الفاتورة…");
   const body=new FormData();body.append("files",file,"bill."+(file.type.split("/")[1]||"pdf"));
   const res=await fetch("/api/parse-receipt",{method:"POST",headers:{Authorization:"Bearer "+token,...langHeaders()},body,signal:AbortSignal.timeout(52000)});
   void tellSpent();
   if(res.status===429)limited=true;
   if(res.status===402)short=String((await res.json().catch(()=>null))?.error??"");
   if(!res.ok)throw Error();
   const a=await res.json(),date=fast.date||a.date;
   const products:Product[]=a.products.map((p:Product&{months:number})=>({name:p.name,printed:p.printed,sku:p.sku||"",serial:p.serial||"",price:p.price,qty:qtyField(p.qty),until:date&&Number.isInteger(p.months)&&p.months>0&&p.months<=240?expiry(date,p.months):""}));
   const currency=fast.currency||a.currency;
   const cloud=clean({products,tax:typeof a.tax==="number"?a.tax:null,currency});
   if(!cloud.products.length)throw Error();
   const unit=10**digitsFor(currency||"SAR");
   const sumCloud=cloud.products.reduce((s,p)=>s+Number(p.price||0),0)+(cloud.tax||0);
   const matched=a.total!=null&&cloud.products.every(p=>p.price!=="")&&Math.round(sumCloud*unit)===Math.round(Number(a.total)*unit);
   const conflict=fast.amount!=null&&a.total!=null&&Math.round(Number(a.total)*unit)!==Math.round(fast.amount*unit);
   const useCloud=fast.amount==null||(conflict&&matched&&fast.products.length===0&&!fast.date);
   return {r:{vendor:fast.vendor||a.vendor,date,currency,amount:useCloud?a.total:fast.amount,invoiceNumber:fast.invoiceNumber||a.invoiceNumber,receipt:fast.receipt||a.receipt,products:cloud.products,tax:cloud.tax??fast.tax},confidence:conflict || !matched ? "low" : a.confidence,info:conflict?"اختلفت القراءتان في الإجمالي. راجع المبلغ في الأصل قبل الحفظ":"قراءة بالذكاء الاصطناعي"};
  }catch{info=short?short+" استُخدمت قراءة الجهاز":limited?"وصلت حد القراءة الذكية لليوم، استُخدمت قراءة الجهاز":"تعذّر القارئ الذكي، استُخدمت قراءة الجهاز"}
 }
 report(info+"…");
 const deep=clean(await readBill(file,name,report,false,true).catch(()=>fast));
 return {r:{...deep,vendor:fast.vendor||deep.vendor,amount:fast.amount??deep.amount,date:fast.date||deep.date,invoiceNumber:fast.invoiceNumber||deep.invoiceNumber,receipt:fast.receipt||deep.receipt,currency:fast.currency||deep.currency,products:deep.products.length?deep.products:fast.products,tax:fast.tax??deep.tax},info};
}
