import {useEffect,useState} from "react";
import {FX_CACHE_KEY,cachedRate,parseFxCache,rememberRate} from "@/lib/fxCache";

const readCache=()=>{try{return parseFxCache(localStorage.getItem(FX_CACHE_KEY))}catch{return {}}};
export function useRate(from:string,to:string,saved?:number|null){
 const [stored,set]=useState<{pair:string;value:number|null}|null>(saved?{pair:from+to,value:saved}:null);
 const manual=stored?.pair===from+to?stored:null;
 const [data,put]=useState<{pair:string;rate:number|null;date:string;offline?:boolean}>();
 const pair=from+to;
 useEffect(()=>{
  if(from===to||manual)return;
  const c=new AbortController();
  fetch("/api/quote?from="+from+"&to="+to,{signal:c.signal}).then(async r=>{
   if(!r.ok)throw Error();
   const q=await r.json();
   const rate=Number.isFinite(q.rate)&&q.rate>0?Number(q.rate.toFixed(8)):null;
   if(rate)try{localStorage.setItem(FX_CACHE_KEY,JSON.stringify(rememberRate(readCache(),pair,rate,String(q.date??""))))}catch{}
   if(!c.signal.aborted)put({pair,rate,date:q.date});
  }).catch(()=>{
   if(c.signal.aborted)return;
   // بدون اتصال: آخر سعر ناجح محفوظ على الجهاز
   const hit=cachedRate(readCache(),from,to);
   put(hit?{pair,rate:hit.rate,date:hit.date,offline:true}:{pair,rate:null,date:""});
  });
  return ()=>c.abort();
 },[from,to,pair,manual]);
 const current=data?.pair===pair?data:null;
 const rate=from===to?1:manual?manual.value:current?.rate??null;
 const hint=manual?"سعر محفوظ أو يدوي":!current?"جارٍ جلب سعر الصرف…":current.rate?(current.offline?"آخر سعر محفوظ · "+current.date+" · بدون اتصال، قابل للتعديل":"Frankfurter · "+current.date+" · قابل للتعديل"):"تعذّر جلب السعر. أدخله يدويًا";
 return {rate,hint,resetRate:()=>set(null),setRate:(value:number|null)=>set({value,pair})}
}
