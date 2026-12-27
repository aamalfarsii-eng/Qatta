import { getSupabase } from "@/lib/supabase";
import { aiGate } from "@/lib/aiQuota";
import {createWorker,PSM} from "tesseract.js";
import path from "node:path";
export const runtime="nodejs";
export const maxDuration=45;
const failure=(status:number)=>Response.json({error:"تعذرت قراءة الصورة على الخادم"},{status});
export async function POST(req:Request){
 const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1], db=getSupabase();
 if(!token||!db||!(await db.auth.getUser(token)).data.user)return failure(401);
 if(req.headers.get("content-type")!=="image/png"||Number(req.headers.get("content-length"))>4000000)return failure(413);
 const data=Buffer.from(await req.arrayBuffer());
 if(data.length<33||data.length>4000000||data.toString("hex",0,8)!=="89504e470d0a1a0a"||data.readUInt32BE(16)>3000||data.readUInt32BE(20)>5000||data.readUInt32BE(16)*data.readUInt32BE(20)>10000000)return failure(422);
 if((await aiGate(token,"read-bill"))!=="ok")return failure(429);
 let worker:Awaited<ReturnType<typeof createWorker>>|undefined;
 try{
  worker=await createWorker("eng",1,{langPath:path.join(process.cwd(),"node_modules/@tesseract.js-data/eng/4.0.0_best_int"),cacheMethod:"none",errorHandler:()=>{}});
  await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
  const text=(await worker.recognize(data)).data.text;
  return Response.json({text:text.slice(0,65000)},{headers:{"Cache-Control":"no-store"}});
 }catch{return failure(503)}
 finally{await worker?.terminate()}
}
