// /api/quote مع fetch وهمي (الخدمة الحقيقية api.frankfurter.dev محجوبة في بيئة الاختبار)
import test from "node:test";
import assert from "node:assert/strict";
import {GET} from "../../../src/app/api/quote/route.ts";

const today=new Date().toISOString().slice(0,10);
function mock(body:unknown,ok=true){globalThis.fetch=(async()=>({ok,json:async()=>body})) as any}
const call=(from:string,to:string)=>GET(new Request("http://local/api/quote?from="+from+"&to="+to));

test("QTE-01 سعر صحيح يرجع كما هو", async()=>{
  mock([{base:"KWD",quote:"SAR",rate:12.2,date:today}]);
  const r=await call("KWD","SAR");assert.equal(r.status,200);assert.equal((await r.json()).rate,12.2);
});
test("QTE-02 سعر أقدم من 7 أيام يُرفض", async()=>{
  mock([{base:"JPY",quote:"SAR",rate:0.025,date:"2026-01-01"}]);
  assert.equal((await call("JPY","SAR")).status,503);
});
test("QTE-03 زوج عملات مختلف عن المطلوب يُرفض", async()=>{
  mock([{base:"USD",quote:"SAR",rate:3.75,date:today}]);
  assert.equal((await call("KWD","SAR")).status,503);
});
test("QTE-04 عملة غير مدعومة ترجع 400 بلا اتصال", async()=>{
  let called=false;globalThis.fetch=(async()=>{called=true}) as any;
  assert.equal((await call("XXX","SAR")).status,400);assert.equal(called,false);
});
test("QTE-05 سعر صفر أو سالب يُرفض", async()=>{
  mock([{base:"SAR",quote:"JPY",rate:0,date:today}]);
  assert.equal((await call("SAR","JPY")).status,503);
});
