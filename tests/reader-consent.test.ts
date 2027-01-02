import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {stripTypeScriptTypes} from "node:module";

// Exercise the real reader with synthetic inputs and no network or credentials.
const source = readFileSync(new URL("../src/lib/unifiedReader.ts", import.meta.url),"utf8");
const outputText = stripTypeScriptTypes(source)
  .replace(/^import .*$/gm,"")
  .replaceAll("export async function","async function")
  .replace('import("./zatcaQr")','Promise.resolve({readZatcaQr})');
for(const [name,online,allow,prompts,posts] of [
  ["offline",false,true,0,0],["declined",true,false,1,0],["approved but unavailable",true,true,1,1]
] as const){
  test("receipt consent: "+name, async()=>{
    const calls:string[]=[];

    const deps={
      readZatcaQr:async()=>null, digitsFor:()=>2,
      splitTax:(products:unknown[])=>({products}),
      readBill:async()=>({products:[],vendor:"Local",amount:17}),
      getSupabase:()=>({auth:{getSession:async()=>({data:{session:{access_token:"mock"}}})}}),
      ask:async()=>{calls.push("ask");return allow},
      langHeaders:()=>({}),tellSpent:()=>{}
    };
    const read=runInNewContext(outputText+"\nunifiedReader",{
      ...deps,navigator:{onLine:online},performance,FormData,AbortSignal,
      fetch:async(url:string)=>{calls.push(url);return {ok:false,status:503}}
    });
    const result=await read(new Blob(["sample"]),"sample.pdf",()=>{});
    assert.deepEqual(calls,[...Array(prompts).fill("ask"),...Array(posts).fill("/api/parse-receipt")]);
    assert.equal(result.r.amount,17);
    assert.equal(result.r.vendor,"Local");
    if(posts)assert.match(result.info,/تعذّر/);
  });
}
