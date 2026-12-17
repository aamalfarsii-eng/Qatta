import {getSupabase} from "./supabase";
import {original,backup,commit,list,openArchive,restore} from "./bills";
import {getLang} from "./i18n";

export function removed(db:IDBDatabase):Promise<Map<string,number>>{
 return new Promise((resolve,reject)=>{
  const out=new Map<string,number>();
  const op=db.transaction("files").objectStore("files").openCursor(IDBKeyRange.bound("removed:","removed:\uffff"));
  op.onerror=()=>reject(op.error);
  op.onsuccess=()=>{const cur=op.result;if(!cur)return resolve(out);out.set(String(cur.key).slice(8),cur.value);cur.continue()};
 });
}
export type Version={id:string;updated:number;deleted:boolean;name:string};
export function versions(names:string[]){
 const newest=new Map<string,Version>();
 for(const name of names){
  const m=name.match(/^(\d{4}-[A-Z0-9]{7})-(\d{10,15})\.(hsb|del)$/);
  if(!m)continue;
  const v={id:m[1],updated:Number(m[2]),deleted:m[3]==="del",name};
  const prev=newest.get(v.id);
  if(!prev||prev.updated<v.updated||(prev.updated===v.updated&&v.deleted))newest.set(v.id,v);
 }
 return newest
}
async function synchronize(owner:string,db:IDBDatabase,active:()=>boolean){
 const client=getSupabase();
 if(!client||(await client.auth.getSession()).data.session?.user.id!==owner)throw Error("session");
 const auth=()=>{if(!active())throw Error("closed")};
 const secret=async()=>client.from("bill_secrets").select("secret").eq("owner",owner).maybeSingle();
 let key=await secret();
 if(!key.error&&!key.data){auth();await client.from("bill_secrets").insert({owner});key=await secret()}
 const pass=key.data?.secret;
 if(!pass||key.error)throw Error("key");
 const storage=client.storage.from("hasba-archive"),dir=owner+"/auto",names:string[]=[];
 for(let offset=0;;offset+=100){
  const result=await storage.list(dir,{limit:100,offset,sortBy:{column:"name",order:"asc"}});
  if(result.error)throw result.error;
  names.push(...result.data.map(f=>f.name));if(result.data.length<100)break;
 }
 const cloud=versions(names),local=new Map((await list(db)).map(b=>[b.id,b])),deleted=await removed(db);
 let changed=false;
 for(const id of new Set([...cloud.keys(),...local.keys(),...deleted.keys()])){
  auth();
  const bill=local.get(id),ts=bill?.updated??deleted.get(id)??0,v=cloud.get(id);
  if(v&&v.updated===ts&&v.deleted===!bill)continue;
  if(v&&(v.updated>ts||(v.updated===ts&&v.deleted))){
   if(v.deleted){
    if(!bill){
     // Persist a newer remote deletion even on a device without the original.
     await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(["list","files"],"readwrite");
      const files=tx.objectStore("files"),key="removed:"+id;
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error);
      const current=tx.objectStore("list").get(id);
      current.onsuccess=()=>{
       if(current.result)return;
       const old=files.get(key);
       old.onsuccess=()=>{if((old.result??0)<v.updated)files.put(v.updated,key)};
      };
     });
     continue;
    }
    if(bill){
     const latest=(await list(db)).find(b=>b.id===id);
     if(!latest||latest.updated!==ts)continue;
     await commit(db,[{bill:{...bill,updated:v.updated},expected:ts}],"remove",false,true)
    }
   }else{
    const file=await storage.download(dir+"/"+v.name);
    if(file.error)throw file.error;
    auth();if(((await removed(db)).get(id)??0)>v.updated)continue;
    await restore(db,file.data,pass,v);
   }
   changed=true;
  }else if(ts){
   const blob=bill?await backup(db,[bill],pass):new Blob(["deleted"]);
   if(bill?.filename&&!(await original(db,bill.id)))throw Error("attachment");
   auth();
   const path=dir+"/"+id+"-"+ts+(bill?".hsb":".del");
   const sent=await storage.upload(path,blob,{upsert:false,contentType:"application/octet-stream",cacheControl:"0"});
   if(sent.error)throw sent.error;
   const stale=names.filter(n=>n.startsWith(id+"-")&&n!==path.split("/").pop()).map(n=>dir+"/"+n);
   if(stale.length)await storage.remove(stale);
  }
 }
 if(changed)window.dispatchEvent(new CustomEvent("bills-reload",{detail:owner}));
}
export function listenBills(owner:string,status:(msg:string)=>void){
 let stopped=false,running=false,queued=false;
 const run=async()=>{
  if(stopped)return;
  if(running){queued=true;return}
  running=true;status("جارٍ مزامنة الفواتير…");
  try{
   const db=await openArchive(owner);
   try{
    const consentKey="sync-bills:"+owner;
    if(!localStorage.getItem(consentKey)){
      const existing=await list(db);
      if(stopped)return;
      if(existing.length){status("بانتظار تفعيل مزامنة الأرشيف السابق");return}
      localStorage.setItem(consentKey,"1");
    }
    await synchronize(owner,db,()=>!stopped)
   }finally{db.close()}
   if(!stopped){
     const stamp=Date.now();
     try{localStorage.setItem("bills-last:"+owner,String(stamp))}catch{ /* The optional sync timestamp may be unavailable. */ }
     status("تمت المزامنة مع حسابك · "+new Date(stamp).toLocaleTimeString(getLang()==="en"?"en-GB":"ar-SA",{hour:"2-digit",minute:"2-digit"}));
   }
  }catch{
   if(!stopped){
    let last=0;try{last=Number(localStorage.getItem("bills-last:"+owner))}catch{ /* The optional sync timestamp may be unavailable. */ }
    status("المزامنة معلّقة · ستُعاد المحاولة تلقائيًا"+(last?" · آخر نجاح "+new Date(last).toLocaleString(getLang()==="en"?"en-GB":"ar-SA-u-ca-gregory"):""))
   }
  }
  finally{running=false;if(queued&&!stopped){queued=false;void run()}}
 };
 const write=(e:Event)=>{if((e as CustomEvent).detail==="hasba-bills-v1:"+owner)void run()};
 const visible=()=>{if(!document.hidden)void run()};
 window.addEventListener("bills-written",write);window.addEventListener("online",visible);
 document.addEventListener("visibilitychange",visible);
 const timer=setInterval(visible,90000);void run();
 return ()=>{stopped=true;clearInterval(timer);window.removeEventListener("bills-written",write);window.removeEventListener("online",visible);document.removeEventListener("visibilitychange",visible)};
}
