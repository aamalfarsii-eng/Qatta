import {parseBill} from "./billParse";
const texts=new WeakMap<Blob,string>();
const base="/bill-reader/";
async function scan(canvas:HTMLCanvasElement,report:(v:string)=>void,online:boolean){
 const c=canvas,ctx=c.getContext("2d")!;

let {width:W,height:H}=c;const imgData=ctx.getImageData(0,0,W,H),data=imgData.data;
function clean(start:number,step:number,n:number,min:number){let run=0;for(let j=0;j<=n;j++){let v=start+j*step;if(j<n&&data[v]<191){run++;continue}if(run>=min)for(let k=v-run*step;k<v;k+=step)data[k]=data[k+1]=data[k+2]=255;run=0}}
for(let y=0;y<H;y++)clean(y*W*4,4,W,W*.09);
for(let x=0;x<W;x++)clean(x*4,4*W,H,W*.054);
ctx.putImageData(imgData,0,0);
  if(online){
   report("جارٍ تحليل صورة الفاتورة على خادم حسبة…");
   const db=(await import("./supabase")).getSupabase();
   const token=(await db?.auth.getSession())?.data.session?.access_token;
   if(!token)throw Error("login");
   const png=await new Promise<Blob|null>(resolve=>c.toBlob(resolve,"image/png"));
   if(!png||png.size>4000000)throw Error("size");
   const res=await fetch("/api/read-bill",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"image/png"},body:png,signal:AbortSignal.timeout(44000)});
   if(!res.ok)throw Error(res.status===401?"login":"server");
   return String((await res.json()).text||"");
  }
 report("جارٍ تحميل قارئ الصور العربي والإنجليزي على جهازك…");
 const job=queue.then(async()=>{
  clearTimeout(idle);progress=report;
  try{
   const w=await (worker??=startWorker(base));
   return (await w.recognize(c)).data.text;
  }catch(error){await dropWorker();throw error}
  finally{idle=setTimeout(()=>void dropWorker(),120000)}
 });
 queue=job.catch(()=>{});
 return job;
}
// العامل الواحد يخدم كل الصفحات بالتتابع، ويُقفل بعد دقيقتين خمول لتحرير الذاكرة
let worker:Promise<import("tesseract.js").Worker>|undefined;
let queue:Promise<unknown>=Promise.resolve();
let idle:ReturnType<typeof setTimeout>|undefined;
let progress:(v:string)=>void=()=>{};
async function startWorker(base:string){
 const {createWorker,PSM}=await import("tesseract.js");
 const w=await createWorker(["ara","eng"],1,{workerPath:base+"worker.min.js",corePath:location.origin+base+"core.wasm.js",langPath:location.origin+base.slice(0,-1),logger:m=>{if(m.status==="recognizing text")progress("قراءة الصورة "+Math.round(100*m.progress)+"٪")}});
 await w.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
 return w;
}
async function dropWorker(){
 const current=worker;worker=undefined;
 if(current)await current.then(w=>w.terminate()).catch(()=>{});
}
export async function readBill(file:Blob,name:string,report:(v:string)=>void,online=false,deep=false){
 const canvas=document.createElement("canvas");
 const ctx=canvas.getContext("2d")!;
 async function imageResult(base?:ReturnType<typeof parseBill>){
  const qr=await (await import("./qrBill")).readTaxCode(canvas).catch(()=>null);
  const hint=qr?qr.vendor+"\nDate: "+qr.date+"\n":"";
  if(qr&&!online&&!deep){
    const parsed=parseBill(hint,name);
    return {...parsed,vendor:base?.vendor||parsed.vendor||qr.vendor,invoiceNumber:base?.invoiceNumber||parsed.invoiceNumber,amount:qr.amount,date:qr.date,currency:base?.currency||parsed.currency,products:base?.products||[],tax:base?.tax??parsed.tax};
  }
  if(!online&&!deep)return base||parseBill("",name);
  // In a tabular receipt, restrict recognition to the header and transaction grid.
  if(!deep){
    const w=canvas.width,h=canvas.height,px=ctx.getImageData(0,0,w,h).data;
    const bands:number[]=[];
    for(let y=0;y<h;y++){
     let n=0;for(let x=0;x<w;x+=4)if(px[4*(y*w+x)]<145)n++;
     if(n>w*.16&&(!bands.length||y-bands[bands.length-1]>5))bands.push(y);
    }
    if(bands.length>=6){
     const first=bands.findIndex((y,i)=>bands[i+5]-y<w*.43);
     if(first>=0){
      const start=Math.max(0,bands[first]-Math.round(w*.14));
      const end=Math.min(h,bands[first]+Math.round(w*.54));
      if(end-start<h*.78){const part=ctx.getImageData(0,start,w,end-start);canvas.height=part.height;ctx.putImageData(part,0,0)}
     }
    }
  }
  const parsed=parseBill(hint+await scan(canvas,report,online),name,true);
  if(qr){parsed.amount=qr.amount;parsed.vendor=parsed.vendor||qr.vendor;parsed.date=qr.date}
  return parsed;
 }
 if(file.type==="application/pdf"){
  report("جارٍ قراءة نص الفاتورة على جهازك…");
  const url=base+"pdf.min.mjs";
  const pdf:typeof import("pdfjs-dist/legacy/build/pdf.mjs")=await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
  pdf.GlobalWorkerOptions.workerSrc=base+"pdf.worker.min.mjs";
  const task=pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,maxImageSize:16000000});
  task.onPassword=()=>{void task.destroy()};
  try{
   const doc=await task.promise;
   let text=texts.get(file)??"";
   if(!texts.has(file)){
   for(let i=1;i<=Math.min(8,doc.numPages);i++){
    const page=await doc.getPage(i);
    const rows=new Map<number,{x:number;s:string}[]>();
    for(const item of (await page.getTextContent()).items){
     if(!("str" in item)||!item.str.trim())continue;
     const y=Math.round(item.transform[5]),key=[y,y-1,y+1,y-2,y+2].find(k=>rows.has(k))??y;
     if(!rows.has(key))rows.set(key,[]);
     rows.get(key)!.push({x:item.transform[4],s:item.str.trim()});
    }
    // For mixed RTL/LTR product rows PDF.js may reorder a model and
    // concatenate the warranty duration to the serial. Recover the original
    // glyph sequence only when all Latin letters and digits match that row.
    const signature=(x:string)=>x.replace(/[^A-Za-z0-9]/g,"").split("").sort().join("");
    const pageText=Array.from(rows.values()).flat().map(a=>a.s).join(" ").normalize("NFKC");
    if(/جرير|jarir/i.test(pageText)&&/ضمان|warranty/i.test(pageText)){
     try{
      const ops=await page.getOperatorList();
      const originals=new Map<string,string>();
      ops.fnArray.forEach((op:number,k:number)=>{
       if(op!==pdf.OPS.showText)return;
       const glyphs=ops.argsArray[k]?.[0];
       if(!Array.isArray(glyphs))return;
       const raw=glyphs.map(g=>g?.unicode||"").join("").normalize("NFKC").trim();
       if(!/[؀-ۿ]/.test(raw))return;
       const key=signature(raw);
       if(key.length<6)return;
       if(/^\d{2}-[A-Z0-9]+/i.test(raw)&&/(رهش|شهر)/.test(raw)){
        const months=raw.match(/رهش\s*(\d{1,2})|(\d{1,2})\s*شهر/);
        if(months)originals.set(key,raw.split(/[؀-ۿ]/)[0].trim()+" Warranty: "+(months[1]||months[2])+" months");
       }else if(/^[A-Z].*#WP@/i.test(raw))originals.set(key,raw.split(/[؀-ۿ]/)[0].trim().replace(/#WP@\d+$/i,""));
      });
      for(const row of rows.values())for(const item of row)item.s=originals.get(signature(item.s))||item.s;
     }catch{/* Keep the text layer if font data is unavailable. */}
    }
    text+="\n"+Array.from(rows).sort((a,b)=>b[0]-a[0]).map(([,r])=>r.sort((a,b)=>a.x-b.x).map(a=>a.s).join(" ")).join("\n");
   }
   texts.set(file,text);
   }
   const r=parseBill(text,name);
   if(!deep&&!online&&r.amount!=null&&r.date&&r.vendor&&r.products.length&&r.products.every(p=>p.price))return r;
   report(online||deep?"جارٍ تجهيز صورة الصفحة الأولى…":"جارٍ البحث عن رمز الفاتورة…");
   const page=await doc.getPage(1),v=page.getViewport({scale:1});
   const viewport=page.getViewport({scale:Math.min(deep||online?3.5:2,2200/v.width,3400/v.height)});
   canvas.width=viewport.width;canvas.height=viewport.height;
   try{
    await page.render({canvas,viewport}).promise;
    const o=await imageResult(r);
    return {receipt:r.receipt,vendor:r.vendor||o.vendor,date:r.date||o.date,currency:r.currency||o.currency,amount:r.amount??o.amount,invoiceNumber:r.invoiceNumber||o.invoiceNumber,products:r.products.length?r.products:o.products,tax:r.tax??o.tax};
   }catch(e){if(online)throw e;return r}
  }finally{await task.destroy()}
 }
 const img=await createImageBitmap(file);
 const scale=Math.min(deep||online?3:1450/Math.max(img.width,img.height),2200/img.width,4700/img.height,Math.sqrt(10000000/(img.width*img.height)));
 canvas.width=img.width*scale;canvas.height=img.height*scale;
 ctx.filter="grayscale(1) contrast(1.5)";ctx.drawImage(img,0,0,canvas.width,canvas.height);img.close();
 return imageResult();
}
