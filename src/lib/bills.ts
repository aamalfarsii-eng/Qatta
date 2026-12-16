import { toLatinDigits } from "./phone.ts";

export type Product = { name:string; serial:string; until:string };
export type Bill = {
  id:string; vendor:string; ref:string; date:string; amount:string; currency:string;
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
export function normalize(text:string) {
  return toLatinDigits(text).toLowerCase().normalize("NFKC").replace(/[أإآ]/g,"ا").replace(/[\u064b-\u065fـ]/g,"").replace(/[\s–-]+/g,"");
}
export function numberForBill() {
  const chars="23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const code=Array.from(crypto.getRandomValues(new Uint8Array(7)), b=>chars[b%chars.length]).join("");
  return new Date().getFullYear()+"-"+code;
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
type Row={bill:Bill; file?:Blob};
export function commit(db:IDBDatabase,rows:Row[],mode:"add"|"edit"|"remove"):Promise<void> {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(["list","files"],"readwrite");
    tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
    const meta=tx.objectStore("list"),docs=tx.objectStore("files");
    for(const {bill,file} of rows) {
      if(mode==="remove"){meta.delete(bill.id);docs.delete(bill.id);continue}
      if(mode==="add") meta.add(bill);
      else {
        const check=meta.get(bill.id);
        check.onsuccess=()=>{if(!check.result) tx.abort();else meta.put(bill)};
      }
      if(file) docs.put(file,bill.id);
    }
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
export async function restore(db:IDBDatabase,file:Blob,pass:string) {
  if(await file.slice(0,4).text()!=="HSB1") throw Error();
  const raw=await file.arrayBuffer();
  const data=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(raw.slice(20,32))},await key(pass,new Uint8Array(raw.slice(4,20))),raw.slice(32));
  let start=4+new DataView(data).getUint32(0);
  const meta=JSON.parse(new TextDecoder().decode(data.slice(4,start)));
  const existing=new Set((await list(db)).map(b=>b.id)), rows:Row[]=[];
  if(!Array.isArray(meta)) throw Error();
  for(const {bill,size,type} of meta) {
    if(!Number.isSafeInteger(size)||size<0||size>limit||start+size>data.byteLength||!!bill.filename!==!!size||(size&&!files.includes(type))||
      !/^\d{4}-[A-Z0-9]{7}$/.test(bill.id)||!Array.isArray(bill.products)||!Number.isFinite(bill.updated)||
      ![bill.vendor,bill.ref,bill.folder,bill.amount,bill.currency,bill.date,bill.notes,bill.filename,...bill.products.flatMap((p:Product)=>[p.name,p.serial,p.until])].every(x=>typeof x==="string")) throw Error();
    if(!existing.has(bill.id)) rows.push({bill,file:size?new Blob([data.slice(start,start+size)],{type}):undefined});
    start+=size;
  }
  if(start!==data.byteLength) throw Error();
  if(rows.length) await commit(db,rows,"add");
  return [rows.length,meta.length-rows.length];
}
