import {getSupabase} from "./supabase";
import {original,backup,commit,list,openArchive,restore,unpack,type Bill} from "./bills";
import {conflictCopy,mergeBills} from "./billMerge";
import {getLang} from "./i18n";

export function removed(db:IDBDatabase):Promise<Map<string,number>>{
 return new Promise((resolve,reject)=>{
  const out=new Map<string,number>();
  const op=db.transaction("files").objectStore("files").openCursor(IDBKeyRange.bound("removed:","removed:\uffff"));
  op.onerror=()=>reject(op.error);
  op.onsuccess=()=>{const cur=op.result;if(!cur)return resolve(out);out.set(String(cur.key).slice(8),cur.value);cur.continue()};
 });
}
// «الأساس»: آخر نسخة من الفاتورة اتفق عليها هذا الجهاز والسحابة. به نعرف من عدّل فعلًا بدل الاعتماد على ساعة الجهاز.
function bases(db:IDBDatabase):Promise<Map<string,Bill>>{
 return new Promise((resolve,reject)=>{
  const out=new Map<string,Bill>();
  const op=db.transaction("files").objectStore("files").openCursor(IDBKeyRange.bound("base:","base:\uffff"));
  op.onerror=()=>reject(op.error);
  op.onsuccess=()=>{const cur=op.result;if(!cur)return resolve(out);out.set(String(cur.key).slice(5),cur.value);cur.continue()};
 });
}
function putFiles(db:IDBDatabase,write:(files:IDBObjectStore)=>void):Promise<void>{
 return new Promise((resolve,reject)=>{
  const tx=db.transaction("files","readwrite");
  tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
  write(tx.objectStore("files"));
 });
}
const setBase=(db:IDBDatabase,id:string,bill:Bill|undefined)=>putFiles(db,f=>{if(bill)f.put(bill,"base:"+id);else f.delete("base:"+id)});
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
 const cloud=versions(names),local=new Map((await list(db)).map(b=>[b.id,b])),deleted=await removed(db),known=await bases(db);
 let changed=false,copies=0;
 const read=async(v:Version)=>{const f=await storage.download(dir+"/"+v.name);if(f.error)throw f.error;auth();return f.data};
 const attached=async(b:Bill)=>b.filename?original(db,b.id):undefined;
 const upload=async(id:string,ts:number,bill:Bill|undefined)=>{
  const blob=bill?await backup(db,[bill],pass):new Blob(["deleted"]);
  auth();
  const name=id+"-"+ts+(bill?".hsb":".del");
  const sent=await storage.upload(dir+"/"+name,blob,{upsert:false,contentType:"application/octet-stream",cacheControl:"0"});
  // جهاز آخر وصل للنتيجة نفسها ورفعها قبلنا
  if(sent.error&&!/exist|duplicate/i.test(sent.error.message))throw sent.error;
  // من رفع في نفس اللحظة لم يظهر في القائمة الأولى. نقرأ القائمة ثانية بعد الرفع حتى يراه أحد الطرفين على الأقل
  const seen=await storage.list(dir,{limit:100,search:id});
  if(seen.error)throw seen.error;
  const fresh=seen.data.map(f=>f.name).filter(n=>n!==name&&!names.includes(n));
  names.push(name,...fresh);
  const rival=versions(fresh).get(id);
  if(!rival)await clean(id,name);
  return rival;
 };
 const clean=async(id:string,keep:string)=>{
  const stale=names.filter(n=>n.startsWith(id+"-")&&n!==keep).map(n=>dir+"/"+n);
  if(stale.length)await storage.remove(stale);
 };
 const drop=(id:string,bill:Bill,v:Version)=>commit(db,[{bill:{...bill,updated:v.updated},expected:bill.updated}],"remove",false,true);
 async function settle(id:string,bill:Bill|undefined,gone:number,v:Version|undefined,base:Bill|undefined,depth=0):Promise<void>{
  auth();
  if(depth>4)throw Error("busy");
  const ts=bill?.updated??gone;
  if(v&&v.updated===ts&&v.deleted===!bill){
   if(base?.updated!==bill?.updated)await setBase(db,id,bill);
   return;
  }
  const push=async(b:Bill|undefined,at:number)=>{
   const rival=await upload(id,at,b);
   if(rival)return settle(id,b,b?0:at,rival,base,depth+1);
   await setBase(db,id,b);
  };
  const mineChanged=base?ts!==base.updated:false,theirsChanged=!!v&&(!base||v.updated!==base.updated);
  if(v&&bill&&base&&mineChanged&&theirsChanged){
   if(v.deleted){
    // حُذفت هناك وعُدّلت هنا: يبقى التعديل
    const kept={...bill,updated:Math.max(ts,v.updated)+1};
    await commit(db,[{bill:kept,expected:ts}],"edit",false,true);changed=true;
    return push(kept,kept.updated);
   }
   const [remote]=await unpack(await read(v),pass);
   if(remote?.bill.id!==id||remote.bill.updated!==v.updated)throw Error("version");
   const theirs={...remote.bill,paper:bill.paper},m=mergeBills(base,bill,theirs),mineFile=await attached(bill);
   if(m.loser){
    const lost=conflictCopy(m.loser==="mine"?bill:theirs);
    if(!local.has(lost.id)&&!deleted.has(lost.id)&&!cloud.has(lost.id)){
     await commit(db,[{bill:lost,file:m.loser==="mine"?mineFile:remote.file}],"add",false,true);
     local.set(lost.id,lost);changed=true;copies++;
     await settle(lost.id,lost,0,undefined,undefined);
    }
   }
   await commit(db,[{bill:m.bill,file:m.file==="mine"?mineFile:remote.file,expected:ts}],"edit",false,true);changed=true;
   return push(m.bill,m.bill.updated);
  }
  if(v&&!bill&&gone&&base&&!v.deleted&&theirsChanged){
   // حذفتها هنا وعُدّلت هناك بعد آخر مزامنة: يبقى التعديل
   const [remote]=await unpack(await read(v),pass);
   if(remote?.bill.id!==id)throw Error("version");
   const kept={...remote.bill,updated:Math.max(gone,v.updated)+1};
   await commit(db,[{bill:kept,file:remote.file}],"add",true,true);changed=true;
   return push(kept,kept.updated);
  }
  // بلا أساس (أول مزامنة بعد التحديث) يبقى الحسم للأحدث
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
       files.delete("base:"+id);
       const old=files.get(key);
       old.onsuccess=()=>{if((old.result??0)<v.updated)files.put(v.updated,key)};
      };
     });
     return;
    }
    const latest=(await list(db)).find(b=>b.id===id);
    if(!latest||latest.updated!==ts)return;
    await drop(id,bill,v);
    await setBase(db,id,undefined);
   }else{
    const file=await read(v);
    if(((await removed(db)).get(id)??0)>v.updated)return;
    await restore(db,file,pass,v);
    const now=(await list(db)).find(b=>b.id===id);
    if(now?.updated===v.updated)await setBase(db,id,now);
   }
   changed=true;
  }else if(ts)await push(bill,ts);
 }
 for(const id of new Set([...cloud.keys(),...local.keys(),...deleted.keys()]))await settle(id,local.get(id),deleted.get(id)??0,cloud.get(id),known.get(id));
 if(changed)window.dispatchEvent(new CustomEvent("bills-reload",{detail:owner}));
 return copies;
}
export function listenBills(owner:string,status:(msg:string)=>void){
 let stopped=false,running=false,queued=false;
 const run=async()=>{
  if(stopped)return;
  if(running){queued=true;return}
  running=true;status("جارٍ مزامنة الفواتير…");
  try{
   const db=await openArchive(owner);
   let copies=0;
   try{
    const consentKey="sync-bills:"+owner;
    if(!localStorage.getItem(consentKey)){
      const existing=await list(db);
      if(stopped)return;
      if(existing.length){status("بانتظار تفعيل مزامنة الفواتير السابقة");return}
      localStorage.setItem(consentKey,"1");
    }
    copies=await synchronize(owner,db,()=>!stopped)
   }finally{db.close()}
   if(!stopped&&copies)status("عُدّلت فاتورة على جهازين معًا. حفظنا النسختين في «فواتيري» لتراجعهما.");
   else if(!stopped){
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
