import { toLatinDigits } from "./phone.ts";

export type Product = { printed?:string; sku?:string; barcode?:string; price?:string; qty?:string; name:string; serial:string; until:string };
export type Bill = {
  hash?:string; receipt?:string; paper?:string; tax?:string; id:string; vendor:string; ref:string; date:string; amount:string; currency:string;
  folder:string; notes:string; products:Product[]; filename:string; updated:number;
};
export function localDay(d=new Date()) {
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
}
export function expiry(day:string,months:number) {
  if (!day) return "";
  const d=new Date(day+"T12:00:00"), n=d.getDate();
  d.setDate(1); d.setMonth(d.getMonth()+months);
  d.setDate(Math.min(n,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));
  return localDay(d);
}
export function remaining(until:string,today=localDay()) {
  return until ? Math.round((Date.parse(until)-Date.parse(today))/86400000) : null;
}
/** بحث فقط. لا تغيّر تطبيع البصمات أو الأرقام المخزنة. */
export function invoiceQuery(raw: string) {
  const key = (s: string) => normalize(s).replace(/٫/g, ".").replace(/[٬,]/g, "").replace(/ٱ/g, "ا");
  const term = key(raw);
  return (fields: string[]) => !term || fields.some(field => key(field).includes(term));
}

export function normalize(text:string) {
  return toLatinDigits(text).toLowerCase().normalize("NFKC").replace(/[أإآ]/g,"ا").replace(/[\u064b-\u065fـ]/g,"").replace(/[\s–-]+/g,"");
}
export function numberForBill() {
  const chars="23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const code=Array.from(crypto.getRandomValues(new Uint8Array(7)), b=>chars[b%chars.length]).join("");
  return new Date().getFullYear()+"-"+code;
}
export function paperNumber(n:number){return String(n).padStart(3,"0")}
export function paperLabel(b:Bill){return b.paper||b.id}
export function nextPaper(db:IDBDatabase):Promise<string>{
 return new Promise((resolve,reject)=>{
  const request=db.transaction("files").objectStore("files").get("paperCounter");
  request.onsuccess=()=>resolve(paperNumber((request.result||0)+1));
  request.onerror=()=>reject(request.error);
 })
}
export const files=["application/pdf","image/jpeg","image/png","image/webp","image/gif"];
export const limit=10*1024*1024;

export function openArchive(owner:string):Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const op=indexedDB.open("hasba-bills-v1:"+owner,1);
    op.onupgradeneeded=()=>{op.result.createObjectStore("list",{keyPath:"id"});op.result.createObjectStore("files")};
    op.onerror=()=>reject(op.error);
    op.onsuccess=()=>resolve(op.result);
  });
}
export function list(db:IDBDatabase):Promise<Bill[]> {
  return new Promise((resolve,reject)=>{
    const op=db.transaction("list").objectStore("list").getAll();
    op.onsuccess=()=>resolve(op.result.sort((a:Bill,b:Bill)=>b.date.localeCompare(a.date)||b.updated-a.updated));
    op.onerror=()=>reject(op.error);
  });
}
export function original(db:IDBDatabase,id:string):Promise<Blob> {
  return new Promise((resolve,reject)=>{
    const op=db.transaction("files").objectStore("files").get(id);
    op.onsuccess=()=>op.result ? resolve(op.result) : reject(Error("missing"));
    op.onerror=()=>reject(op.error);
  });
}
type Row={bill:Bill; file?:Blob; expected?:number};
export function commit(db:IDBDatabase,rows:Row[],mode:"add"|"edit"|"remove",restoring=false,remote=false):Promise<void> {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(["list","files"],"readwrite");
    let stale=false;
    const conflict=()=>{stale=true;tx.abort()};
    tx.oncomplete=()=>{resolve();if(!remote&&typeof window!=="undefined")window.dispatchEvent(new CustomEvent("bills-written",{detail:db.name}))};tx.onabort=()=>reject(stale?Error("bill-conflict"):tx.error);
    const meta=tx.objectStore("list"),docs=tx.objectStore("files");
    // Allocate at save time under the same IndexedDB write lock as the documents.
    const saveRows=(last:number,used=new Set<string>())=>{
    for(const {bill,file,expected} of rows) {
      if(mode==="add"&&bill.paper){
        const wanted=Number(bill.paper);
        if(restoring&&!used.has(bill.paper)) last=Math.max(last,wanted);
        else {last++;bill.paper=paperNumber(last)}
        used.add(bill.paper);
      }
      if(mode==="remove"){
        const prior=meta.get(bill.id);
        prior.onsuccess=()=>{
          if(!prior.result||prior.result.updated!==(expected??bill.updated)){conflict();return}
          meta.delete(bill.id);docs.delete(bill.id);
          docs.put(remote?bill.updated:Math.max(Date.now(),bill.updated+1),"removed:"+bill.id);
        };
        continue;
      }
      if(mode==="add"){
        if(remote){
          const deleted=docs.get("removed:"+bill.id);
          deleted.onsuccess=()=>{if((deleted.result??0)>=bill.updated)conflict()};
        }
        meta.add(bill);docs.delete("removed:"+bill.id);
      }
      else {
        const check=meta.get(bill.id);
        check.onsuccess=()=>{if(!check.result||(expected!=null&&check.result.updated!==expected)||check.result.updated>=bill.updated) conflict();else meta.put(bill)};
      }
      if(file) docs.put(file,bill.id);
    }
    if(mode==="add")docs.put(last,"paperCounter");
    };
    if(mode==="add"){
      const counter=docs.get("paperCounter");
      counter.onsuccess=()=>{
        if(!restoring)return saveRows(counter.result||0);
        const prior=meta.getAll();
        prior.onsuccess=()=>saveRows(Math.max(counter.result||0,rows.reduce((n,x)=>Math.max(n,Number(x.bill.paper||0)),0)),new Set(prior.result.map(x=>x.paper)));
      };
    }else saveRows(0);
  });
}
// Encrypted portable backup. Keep binary originals outside the JSON manifest.
async function key(pass:string,salt:Uint8Array<ArrayBuffer>) {
  const seed=await crypto.subtle.importKey("raw",new TextEncoder().encode(pass),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},seed,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
export async function backup(db:IDBDatabase,bills:Bill[],pass:string) {
  const blobs:Blob[]=[], manifest=[];
  for(const bill of bills) {
    const blob=bill.filename?await original(db,bill.id):null;
    if(blob) blobs.push(blob);
    manifest.push({bill,size:blob?.size||0,type:blob?.type||""});
  }
  const meta=new TextEncoder().encode(JSON.stringify(manifest)), len=new ArrayBuffer(4);
  new DataView(len).setUint32(0,meta.length);
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv},await key(pass,salt),await new Blob([len,meta,...blobs]).arrayBuffer());
  return new Blob(["HSB1",salt,iv,ciphertext],{type:"application/octet-stream"});
}
/** يفك النسخة المشفرة ويتحقق من محتواها دون حفظ */
export async function unpack(file:Blob,pass:string):Promise<{bill:Bill;file?:Blob}[]> {
  if(await file.slice(0,4).text()!=="HSB1") throw Error();
  const raw=await file.arrayBuffer();
  const data=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(raw.slice(20,32))},await key(pass,new Uint8Array(raw.slice(4,20))),raw.slice(32));
  let start=4+new DataView(data).getUint32(0);
  const meta=JSON.parse(new TextDecoder().decode(data.slice(4,start)));
  const rows:{bill:Bill;file?:Blob}[]=[];
  if(!Array.isArray(meta)) throw Error();
  for(const {bill,size,type} of meta) {
    if(!Number.isSafeInteger(size)||size<0||size>limit||start+size>data.byteLength||!!bill.filename!==!!size||(size&&!files.includes(type))||
      !/^\d{4}-[A-Z0-9]{7}$/.test(bill.id)||(bill.paper!==undefined&&(typeof bill.paper!=="string"||!/^\d{3,10}$/.test(bill.paper)||Number(bill.paper)<1))||!Array.isArray(bill.products)||!Number.isFinite(bill.updated)||
      ![bill.hash??"",bill.receipt??"",bill.tax??"",bill.vendor,bill.ref,bill.folder,bill.amount,bill.currency,bill.date,bill.notes,bill.filename,...bill.products.flatMap((p:Product)=>[p.name,p.printed??"",p.serial,p.until,p.price??"",p.sku??"",p.barcode??"",p.qty??""])].every(x=>typeof x==="string")) throw Error();
    rows.push({bill,file:size?new Blob([data.slice(start,start+size)],{type}):undefined});
    start+=size;
  }
  if(start!==data.byteLength) throw Error();
  return rows;
}
export async function restore(db:IDBDatabase,file:Blob,pass:string,sync?:{id:string;updated:number}) {
  const meta=await unpack(file,pass);
  const existing=new Map((await list(db)).map(b=>[b.id,b])), rows:Row[]=[];
  for(const {bill,file} of meta) {
    if(sync){
      if(meta.length!==1||bill.id!==sync.id||bill.updated!==sync.updated)throw Error("version");
      const prior=existing.get(bill.id);
      if(prior&&prior.updated>=sync.updated)continue;
      if(prior)bill.paper=prior.paper;
    }else if(!existing.has(bill.id)){bill.updated=Date.now()}
    if(sync||!existing.has(bill.id)) rows.push({bill,file});
  }
  rows.sort((a,b)=>Number(a.bill.paper||0)-Number(b.bill.paper||0));
  const prev=rows.map(r=>r.bill.paper);
  if(rows.length) await commit(db,rows,sync&&existing.has(sync.id)?"edit":"add",true,!!sync);
  const changed=rows.flatMap((r,i)=>r.bill.paper!==prev[i]?[prev[i]+" ← "+r.bill.paper]:[]);
  return [rows.length,meta.length-rows.length,changed.join("، ")] as const;
}

/** بصمة محتوى المرفق: تكشف الملف نفسه حتى لو ما في رقم فاتورة أو قُرئت البيانات بشكل مختلف */
export async function fileHash(file:Blob){
 const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
 return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("");
}
export function sameFile(a:Pick<Bill,"hash">,b:Pick<Bill,"hash">){return !!a.hash&&a.hash===b.hash}

/** Group possible cross-device duplicates for human review, never discard originals. */
export function duplicateGroups(rows:Bill[]):Bill[][]{
 const groups=new Map<string,Bill[]>();
 const add=(key:string,row:Bill)=>{const group=groups.get(key);if(group)group.push(row);else groups.set(key,[row])};
 for(const row of rows){
  if(row.hash)add("file:"+row.hash,row);
  const reference=normalize(row.ref)||normalize(row.receipt||"");
  const merchant=normalize(row.vendor);
  if(!reference||!merchant||!row.date||!row.currency||!(Number(row.amount)>0))continue;
  add(JSON.stringify([merchant,reference,row.date,row.currency,Number(row.amount)]),row);
 }
 const seen=new Set<string>();
 return [...groups.values()].filter(group=>{
  if(group.length<2)return false;
  const ids=group.map(b=>b.id).sort().join();
  return !seen.has(ids)&&!!seen.add(ids);
 });
}
