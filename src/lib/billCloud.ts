import {getSupabase} from "./supabase";
import {backup,restore,list} from "./bills";

export async function cloudAvailable(owner:string){
 const client=getSupabase();
 if(!client)return false;
 const {data}=await client.auth.getSession();
 if(data.session?.user.id!==owner)return false;
 const result=await client.rpc("hasba_archive_ready");
 return !result.error&&result.data===true;
}
export async function transferArchive(owner:string,db:IDBDatabase,mode:"sync"|"remove",pass:string){
 const client=getSupabase();
 if(!client||(await client.auth.getUser()).data.user?.id!==owner)throw Error("session");
 const storage=client.storage.from("hasba-archive"),path=owner+"/bills.hsb";
 if(mode==="remove"){
  const r=await storage.remove([path]);if(r.error)throw r.error;
  return "حُذفت النسخة اليدوية القديمة فقط.";
 }
 async function revision(){
  const r=await storage.list(owner,{search:"bills.hsb"});
  if(r.error)throw r.error;
  const row=r.data.find(o=>o.name==="bills.hsb");
  return row?row.id+"-"+row.updated_at:null;
 }
 const before=await revision();
 let added=0,changed="";
 if(before){
  const r=await storage.download(path,{cacheNonce:String(Date.now())});
  if(r.error||!r.data)throw Error("read");
  const result=await restore(db,r.data,pass);
  added=result[0];changed=result[2];
 }
 return before?"استُعيدت "+added+" من النسخة القديمة. "+changed:"لا توجد نسخة قديمة.";
}
