import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { outboxKey } from "../src/lib/outbox.ts";

test("account changes never reuse another queue", () => {
 const a = outboxKey("alpha"), b = outboxKey("beta");
 assert.notEqual(a,b);
 const disk = new Map([[a,"pending"]]);
 assert.equal(disk.get(b),undefined);
 assert.equal(disk.get(outboxKey("alpha")),"pending");
 assert.equal(outboxKey(""),null);
 assert.equal(outboxKey(null),null);
 assert.equal(a,"qatta:outbox:alpha");
});

test("offline navigation falls back to app shell; API and cross-origin requests bypass cache",async()=>{
 const origin="https://example.test";
 let handler!: (e:unknown)=>void;
 const shell={ok:true};
 const self={location:{origin},addEventListener:(name:string,fn:typeof handler)=>{if(name==="fetch") handler=fn;}};
 const caches={match:async(k:unknown)=>k==="/"?shell:undefined};
 runInNewContext(readFileSync(new URL("../public/sw.js",import.meta.url),"utf8"),{self,caches,URL,fetch:async()=>{throw Error("offline");}});
 function request(path:string,method="GET"){
   let result:Promise<unknown>|undefined;
   handler({request:{url:new URL(path,origin).href,method,mode:"navigate"},respondWith:(r:Promise<unknown>)=>{result=r;}});
   return result;
 }
 assert.equal(await request("/?event=a"),shell);
 assert.equal(request("/api/bills"),undefined);
 assert.equal(request("https://remote.test/"),undefined);
 assert.equal(request("/","POST"),undefined);
});
