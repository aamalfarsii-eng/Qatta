import {useEffect,useState} from "react";
export function useRate(from:string,to:string,saved?:number|null){
 const [manual,set]=useState<{value:number|null}|null>(saved?{value:saved}:null);
 const [data,put]=useState<{pair:string;rate:number|null;date:string}>();
 const pair=from+to;
 useEffect(()=>{
  if(from===to||manual)return;
  const c=new AbortController();
  fetch("/api/quote?from="+from+"&to="+to,{signal:c.signal}).then(async r=>{
   if(!r.ok)throw Error();
   const q=await r.json();
   if(!c.signal.aborted)put({pair,rate:q.rate,date:q.date});
  }).catch(()=>{if(!c.signal.aborted)put({pair,rate:null,date:""})});
  return ()=>c.abort();
 },[from,to,pair,manual]);
 const current=data?.pair===pair?data:null;
 const rate=from===to?1:manual?manual.value:current?.rate??null;
 const hint=manual?"سعر محفوظ أو يدوي":!current?"جارٍ جلب سعر الصرف…":current.rate?"Frankfurter · "+current.date+" · قابل للتعديل":"تعذّر جلب السعر. أدخله يدويًا";
 return {rate,hint,resetRate:()=>set(null),setRate:(value:number|null)=>set({value})}
}
