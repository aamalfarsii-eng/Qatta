import {SUPPORTED_CURRENCIES} from "@/types/budget";
export async function GET(req:Request){
 const params=new URL(req.url).searchParams,base=params.get("from")||"",quote=params.get("to")||"";
 if(![base,quote].every(c=>SUPPORTED_CURRENCIES.includes(c)))return Response.json({}, {status:400});
 try{
  const r=await fetch("https://api.frankfurter.dev/v2/rates?base="+base+"&quotes="+quote,{signal:AbortSignal.timeout(4500),next:{revalidate:3600}});
  const [q]=await r.json();
  if(!r.ok||q.base!==base||q.quote!==quote||!Number.isFinite(q.rate)||q.rate<=0||!/^\d{4}-\d{2}-\d{2}$/.test(q.date)||!Number.isFinite(Date.parse(q.date))||new Date(q.date).toISOString().slice(0,10)!==q.date||Date.parse(q.date)>Date.now()||Date.now()-Date.parse(q.date)>7*86400000)throw Error();
  return Response.json(q,{headers:{"Cache-Control":"public,max-age=1800"}});
 }catch{return Response.json({},{status:503})}
}
