import Anthropic from "@anthropic-ai/sdk";
import {createClient} from "@supabase/supabase-js";
import {cleanEnvValue} from "@/lib/supabase";
import {aiGate} from "@/lib/aiQuota";
import {costMeter} from "@/lib/aiCost";
import {holdPoints} from "@/lib/pointsHold";
import {after} from "next/server";
const goals=["رتب أولويات التنفيذ","حلل تجاوز الميزانية","رتب متابعة الدفعات"];
const recent=new Map<string,number>();
const fields=["budget","actual","forecast","remaining","overdueAmount","lateTasks","review","latePhases","undatedPayments","progress"];
export async function POST(req:Request){
 const fail=(status:number)=>Response.json({error:status},{status});
 const token=req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
 if(!token)return fail(401);
 try{
  const raw=await req.text();
  if(raw.length>1600)return fail(413);
  const {id,topic,currency,stats}=JSON.parse(raw);
  if(typeof id!=="string"||!/^[0-9a-f-]{36}$/i.test(id)||typeof currency!=="string"||!/^[A-Z]{3}$/.test(currency)||!Number.isInteger(topic)||!goals[topic]||!fields.every(k=>Number.isFinite(stats?.[k])))return fail(400);
  const db=createClient(cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL),cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:"Bearer "+token}}});
  const user=(await db.auth.getUser(token)).data.user;
  if(!user)return fail(401);
  const {data:role,error}=await db.rpc("project_role",{e:id});
  if(error)return fail(503);
  if(!["owner","manager"].includes(role))return fail(403);
  const event=await db.from("events").select("id").eq("type","project").eq("id",id).maybeSingle();
  if(!event.data)return fail(403);
  const now=Date.now();
  for(const [k,v] of recent)if(v<=now)recent.delete(k);
  if(recent.has(user.id))return fail(429);
  recent.set(user.id,now+12000);
  const gate=await aiGate(token,"project");
  if(gate!=="ok")return gate==="limit"?Response.json({error:429,daily:true},{status:429}):fail(503);
  const hold=await holdPoints(token,"project-analysis");
  if(!hold.ok){recent.delete(user.id);return Response.json({error:hold.error},{status:hold.status})}
  const meter=costMeter(token,"project");
  let ok=false;
  after(()=>meter.save(ok));
  try{
  const response=meter.add(await new Anthropic({maxRetries:0,timeout:18000}).messages.create({
   model:process.env.PROJECT_AI_MODEL||"claude-sonnet-4-6",max_tokens:450,
   system:req.headers.get("x-hasba-lang")==="en"?"Answer in English with three short action steps based only on the project's figures. Don't invent reasons, dates or names. The forecast covers spending plus the planned remainder. Overdue amounts are part of the remainder. Don't claim to have taken any action.":"أجب بالعربية بثلاث خطوات تنفيذية قصيرة حسب مؤشرات المشروع فقط. لا تخترع أسباباً أو تواريخ أو أسماء. التوقع يشمل المصروف والمتبقي المخطط. المتأخر جزء من المتبقي. لا تدع تنفيذ أي إجراء.",
   messages:[{role:"user",content:JSON.stringify({goal:goals[topic],currency,...Object.fromEntries(fields.map(k=>[k,stats[k]]))})}]
  }));
  const answer=response.content.find(b=>b.type==="text")?.text.trim();
  ok=Boolean(answer);
  return answer?Response.json({answer},{headers:{"Cache-Control":"no-store"}}):fail(503);
  }finally{await hold.settle(ok)}
 }catch(e){return fail(e instanceof SyntaxError?400:503)}
}
