import {useEffect,useState} from "react";
type Quote={pair:string;rate:number|null;date:string;cached?:boolean};
const KEY="qatta-fx-cache";
/** آخر سعر ناجح لكل زوج: يُستخدم عند انقطاع الاتصال مع توضيح تاريخه */
function readCache(pair:string):Quote|null{
 try{const all=JSON.parse(localStorage.getItem(KEY)||"{}");const q=all[pair];return q&&Number(q.rate)>0?{pair,rate:Number(q.rate),date:String(q.date||""),cached:true}:null}catch{return null}
}
function writeCache(q:Quote){
 try{const all=JSON.parse(localStorage.getItem(KEY)||"{}");all[q.pair]={rate:q.rate,date:q.date};localStorage.setItem(KEY,JSON.stringify(all))}catch{}
}
export function useRate(from:string,to:string,saved?:number|null){
 const [stored,set]=useState<{pair:string;value:number|null}|null>(saved?{pair:from+to,value:saved}:null);
 const manual=stored?.pair===from+to?stored:null;
 const [data,put]=useState<Quote>();
 const pair=from+to;
 useEffect(()=>{
  if(from===to||manual)return;
  const c=new AbortController();
  fetch("/api/quote?from="+from+"&to="+to,{signal:c.signal}).then(async r=>{
   if(!r.ok)throw Error();
   const q=await r.json();
   const next={pair,rate:Number.isFinite(q.rate)&&q.rate>0?Number(q.rate.toFixed(8)):null,date:q.date};
   if(next.rate)writeCache(next);
   if(!c.signal.aborted)put(next);
  }).catch(()=>{if(!c.signal.aborted)put(readCache(pair)??{pair,rate:null,date:""})});
  return ()=>c.abort();
 },[from,to,pair,manual]);
 const current=data?.pair===pair?data:null;
 const rate=from===to?1:manual?manual.value:current?.rate??null;
 const hint=manual?"سعر محفوظ أو يدوي":!current?"جارٍ جلب سعر الصرف…":current.rate?(current.cached?"آخر سعر محفوظ ("+current.date+") لتعذّر الاتصال · راجعه":"Frankfurter · "+current.date+" · قابل للتعديل"):"تعذّر جلب السعر. أدخله يدويًا";
 return {rate,hint,resetRate:()=>set(null),setRate:(value:number|null)=>set({value,pair})}
}
