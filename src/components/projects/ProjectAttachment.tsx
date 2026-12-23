"use client";
import {useEffect,useState,useRef} from "react";
import {getSupabase} from "@/lib/supabase";
type Doc=import("pdfjs-dist/legacy/build/pdf.mjs").PDFDocumentProxy;
const style="rounded-xl bg-teal-50 px-3 py-2 text-sm font-bold text-teal-900";
function Pages({blob}:{blob:Blob}){
 const [doc,setDoc]=useState<Doc>(),[page,num]=useState(1),[error,fail]=useState(false),[loading,wait]=useState(true);
 const canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  let live=true;
  let task:import("pdfjs-dist/legacy/build/pdf.mjs").PDFDocumentLoadingTask|undefined;
  async function load(){
   const url="/bill-reader/pdf.min.mjs"; const pdf:typeof import("pdfjs-dist/legacy/build/pdf.mjs")=await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
   const data=await blob.arrayBuffer();
   if(!live)return;
   pdf.GlobalWorkerOptions.workerSrc="/bill-reader/pdf.worker.min.mjs";
   task=pdf.getDocument({data,isEvalSupported:false,maxImageSize:16000000});
   task.onPassword=()=>{if(live)fail(true);void task?.destroy()};
   const d=await task.promise;
   if(live)setDoc(d);
  }
  void load().catch(()=>{if(live)fail(true)});
  return ()=>{live=false;void task?.destroy()};
 },[blob]);
 useEffect(()=>{
  if(!doc)return;
  let live=true;
  let render:import("pdfjs-dist/legacy/build/pdf.mjs").RenderTask|undefined;
  wait(true);
  void doc.getPage(page).then(async p=>{
   const c=canvas.current;
   if(!live||!c)return;
   const v=p.getViewport({scale:1});
   const viewport=p.getViewport({scale:1800/Math.max(v.width,v.height)});
   c.width=viewport.width;c.height=viewport.height;
   render=p.render({canvas:c,viewport});
   await render.promise;
   if(live)wait(false);
  }).catch(()=>{if(live)fail(true)});
  return ()=>{live=false;render?.cancel()};
 },[doc,page]);
 if(error)return <p>تعذرت المعاينة. نزّل الملف وافتحه بقارئ PDF.</p>;
 return <>{loading&&<p>جارٍ تجهيز الصفحة…</p>}<canvas ref={canvas} className="mx-auto w-full max-w-3xl" style={{visibility:loading?"hidden":"visible"}}/>
 {doc&&doc.numPages>1&&<div className="sticky bottom-0 flex items-center justify-center gap-2 bg-surface py-2">
 <button className={style} disabled={page<=1||loading} onClick={()=>num(page-1)}>السابق</button>
 <span>{page} من {doc.numPages}</span>
 <button className={style} disabled={page>=doc.numPages||loading} onClick={()=>num(page+1)}>التالي</button></div>}</>;
}
export function ProjectAttachment({path,eventId,title}:{path:string;eventId:string;title:string}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [file,setFile]=useState<{url:string;blob:Blob}|null>(null);
 const [busy,setBusy]=useState(false),[error,say]=useState("");
 const filename="مرفق-"+path.split("/").pop();
 useEffect(()=>()=>{if(file)URL.revokeObjectURL(file.url)},[file]);
 async function get(preview:boolean){
  if(busy)return;
  setBusy(true);say("");
  try{
   const db=getSupabase();
   if(!db||!path.startsWith(eventId+"/"))throw Error();
   const {data,error}=await db.storage.from("project-docs").download(path);
   if(error||!data)throw Error();
   if(!dialog.current)return;
   const url=URL.createObjectURL(data);
   if(preview){
    setFile({url,blob:data});dialog.current.showModal();
   }else{
    const a=document.createElement("a");a.href=url;a.download=filename;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
   }
  }catch{say("تعذّر جلب المرفق. راجع الاتصال وصلاحية الوصول ثم أعد المحاولة.")}
  finally{setBusy(false)}
 }
 return <>
 <button className={style} disabled={busy} onClick={()=>void get(true)}>عرض المرفق</button>
 <button className={style} disabled={busy} onClick={()=>void get(false)}>تنزيل</button>
 {(busy||error)&&<span role="status">{busy?"جارٍ جلب الملف…":error}</span>}
 <dialog ref={dialog} className="m-auto max-h-[94dvh] w-[96vw] max-w-3xl overflow-auto rounded-2xl bg-surface p-2 text-ink-900 backdrop:bg-black/60" onClose={()=>setFile(null)}>
 {file&&<><div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-surface py-2">
 <button className={style} onClick={()=>dialog.current?.close()}>إغلاق</button>
 <strong className="min-w-0 truncate">{title}</strong><a className={style} href={file.url} download={filename}>تنزيل</a></div>
 {/\.pdf$/i.test(path)?<Pages blob={file.blob}/>:<img className="mx-auto max-h-[78dvh] max-w-full object-contain" src={file.url} alt={title}/>}</>}
 </dialog></>
}
