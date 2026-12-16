import {parseBill} from "./billParse";
const base="/bill-reader/";
async function scan(canvas:HTMLCanvasElement,report:(v:string)=>void){
 report("جارٍ تحميل قارئ الصور على جهازك…");
 const {createWorker,PSM}=await import("tesseract.js");
 const w=await createWorker("eng",1,{workerPath:base+"worker.min.js",corePath:location.origin+base+"core.wasm.js",langPath:location.origin+base.slice(0,-1),logger:m=>{if(m.status==="recognizing text")report("قراءة الصورة "+Math.round(100*m.progress)+"٪")}});
 try{
  const c=canvas,ctx=c.getContext("2d")!;
let {width:W,height:H}=c;const imgData=ctx.getImageData(0,0,W,H),data=imgData.data;
function clean(start:number,step:number,n:number,min:number){let run=0;for(let j=0;j<=n;j++){let v=start+j*step;if(j<n&&data[v]<191){run++;continue}if(run>=min)for(let k=v-run*step;k<v;k+=step)data[k]=data[k+1]=data[k+2]=255;run=0}}
for(let y=0;y<H;y++)clean(y*W*4,4,W,W*.09);
for(let x=0;x<W;x++)clean(x*4,4*W,H,W*.054);
ctx.putImageData(imgData,0,0);
  await w.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
  return (await w.recognize(c)).data.text;
 }finally{await w.terminate()}
}
export async function readBill(file:Blob,name:string,report:(v:string)=>void){
 const canvas=document.createElement("canvas");
 const ctx=canvas.getContext("2d")!;
 if(file.type==="application/pdf"){
  report("جارٍ قراءة نص الفاتورة على جهازك…");
  const pdf=await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdf.GlobalWorkerOptions.workerSrc=base+"pdf.worker.min.mjs";
  const task=pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,maxImageSize:16000000});
  task.onPassword=()=>{void task.destroy()};
  try{
   const doc=await task.promise;
   let text="";
   for(let i=1;i<=Math.min(8,doc.numPages);i++){
    const page=await doc.getPage(i);
    const rows=new Map<number,{x:number;s:string}[]>();
    for(const item of (await page.getTextContent()).items){
     if(!("str" in item)||!item.str.trim())continue;
     const y=Math.round(item.transform[5]),key=[y,y-1,y+1,y-2,y+2].find(k=>rows.has(k))??y;
     if(!rows.has(key))rows.set(key,[]);
     rows.get(key)!.push({x:item.transform[4],s:item.str.trim()});
    }
    text+="\n"+Array.from(rows).sort((a,b)=>b[0]-a[0]).map(([,r])=>r.sort((a,b)=>a.x-b.x).map(a=>a.s).join(" ")).join("\n");
   }
   const r=parseBill(text,name);
   if(r.amount!=null&&r.date&&r.vendor)return r;
   report("نص PDF غير مكتمل. جارٍ فحص صورة الصفحة الأولى…");
   const page=await doc.getPage(1),v=page.getViewport({scale:1});
   const viewport=page.getViewport({scale:Math.min(3.5,2200/v.width,3400/v.height)});
   canvas.width=viewport.width;canvas.height=viewport.height;
   try{
    await page.render({canvas,viewport}).promise;
    const o=parseBill(await scan(canvas,report),name,true);
    return {vendor:r.vendor||o.vendor,date:r.date||o.date,currency:r.currency||o.currency,amount:r.amount??o.amount,invoiceNumber:r.invoiceNumber||o.invoiceNumber,products:r.products.length?r.products:o.products};
   }catch{return r}
  }finally{await task.destroy()}
 }
 const img=await createImageBitmap(file);
 const scale=Math.min(3,2200/img.width,4700/img.height,Math.sqrt(10000000/(img.width*img.height)));
 canvas.width=img.width*scale;canvas.height=img.height*scale;
 ctx.filter="grayscale(1) contrast(1.5)";ctx.drawImage(img,0,0,canvas.width,canvas.height);img.close();
 return parseBill(await scan(canvas,report),name,true);
}
