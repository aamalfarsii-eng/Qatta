// تحويل العملات والتقريب: الريال (2 منازل)، الدينار الكويتي (3)، الين (0)
import test from "node:test";
import assert from "node:assert/strict";
import {toBase,suggestAllocations,unallocatedBudget,computeTotals} from "../../../src/lib/accounting.ts";
import {formatMoney,parseAmountInput} from "../../../src/lib/format.ts";
import {defaultRate} from "../../../src/lib/factory.ts";
import {totalGap,linesSum} from "../../../src/lib/receipt.ts";
import {bundle} from "./helpers.ts";

const decimals=(n:number)=>(String(n).split(".")[1]||"").length;

test("FX-01 من وإلى الريال والدينار والين بدقة كل عملة", ()=>{
  assert.equal(toBase(100,0.0817,"KWD"),8.17);        // SAR→KWD
  assert.equal(toBase(12.345,12.24,"SAR"),151.1);     // KWD→SAR = 151.1028 → 151.10
  assert.equal(toBase(100,39.87,"JPY"),3987);         // SAR→JPY
  assert.equal(toBase(1500,0.02508,"SAR"),37.62);     // JPY→SAR
  assert.equal(toBase(1.234,488.3,"JPY"),603);        // KWD→JPY = 602.56 → 603
  assert.equal(toBase(1000,0.002048,"KWD"),2.048);    // JPY→KWD
  assert.equal(toBase(99.99,150.123,"JPY"),15011);    // لا كسور في الين
});

test("FX-02 حدود التقريب نصف للأعلى للقيم الصغيرة", ()=>{
  assert.equal(toBase(1.005,1,"SAR"),1.01);
  assert.equal(toBase(2.675,1,"SAR"),2.68);
  assert.equal(toBase(1.0005,1,"KWD"),1.001);
  assert.equal(toBase(2.5,1,"JPY"),3);
  assert.equal(toBase(-1.005,1,"SAR"),-1.01);
});

test("FX-03 [BUG-FX-01] ناتج الضرب عند نصف هللة يُقرّب للأسفل أحيانًا",{todo:"BUG-FX-01"},()=>{
  // 0.58 دولار × 3.75 = 2.175 ريال بالضبط، المتوقع 2.18 والفعلي 2.17
  assert.equal(toBase(0.58,3.75,"SAR"),2.18);
  // 0.813 × 2.5 = 2.0325 دينار، المتوقع 2.033
  assert.equal(toBase(0.813,2.5,"KWD"),2.033);
});

test("FX-04 [BUG-FX-02] السعر الافتراضي يُقرَّب لأربع منازل فيفقد الدقة بين الين والدينار",{todo:"BUG-FX-02"},()=>{
  const r=defaultRate("JPY","KWD");          // الصحيح 0.025/12.2 = 0.0020492
  const err=Math.abs(r-0.025/12.2)/(0.025/12.2);
  assert.ok(err<0.001,"الخطأ النسبي "+(err*100).toFixed(1)+"٪ (السعر "+r+")");
});

test("FX-05 السعر الافتراضي بين الريال والدينار والين معقول", ()=>{
  assert.equal(defaultRate("KWD","SAR"),12.2);
  assert.equal(defaultRate("JPY","SAR"),0.025);
  assert.equal(defaultRate("SAR","JPY"),40);
  assert.equal(defaultRate("SAR","SAR"),1);
});

test("FX-06 عرض المبالغ بعدد منازل كل عملة", ()=>{
  assert.equal(formatMoney(12.3,"KWD"),"12.300 د.ك");
  assert.equal(formatMoney(12.3456,"KWD"),"12.346 د.ك");
  assert.equal(formatMoney(1500.4,"JPY"),"1,500 ¥");
  assert.equal(formatMoney(0.1+0.2,"SAR"),"0.30 ر.س");
});

test("FX-07 [ملاحظة] المبلغ الصحيح يُعرض بلا منازل حتى للدينار", ()=>{
  // 12 د.ك تُعرض "12 د.ك" بينما 12.3 تُعرض "12.300 د.ك": سلوك مقصود لكنه غير متسق
  assert.equal(formatMoney(12,"KWD"),"12 د.ك");
});

test("FX-08 إدخال المبالغ بالأرقام العربية والفواصل", ()=>{
  assert.equal(parseAmountInput("١٬٢٣٤٫٥٦٧"),1234.567);
  assert.equal(parseAmountInput("1,234.567"),1234.567);
  assert.equal(parseAmountInput("12,5"),12.5);
  assert.equal(parseAmountInput("1.234,5"),1234.5);
});

test("FX-09 [BUG-FX-03] «12,345» تُقرأ آلافًا حتى في عملة بثلاث منازل",{todo:"BUG-FX-03"},()=>{
  // في الكويت تكتب الفاصلة كسرًا أحيانًا؛ القيمة غامضة ويجب أن تُرفض أو يُسأل المستخدم
  assert.equal(parseAmountInput("12,345"),null);
});

test("FX-10 [BUG-FX-04] توزيع الميزانية بالدينار والين يتجاهل دقة العملة",{todo:"BUG-FX-04"},()=>{
  const jpy=suggestAllocations(1001);
  assert.ok(Object.values(jpy).every(v=>Number.isInteger(v)),"ين بكسور: "+JSON.stringify(jpy));
  const kwd=suggestAllocations(10.001);
  const sum=Object.values(kwd).reduce((a,b)=>a+b,0);
  assert.equal(Math.round(sum*1000),10001,"مجموع التوزيع "+sum);
});

test("FX-11 [BUG-FX-05] غير الموزّع في حدث بالدينار يحذف الفلوس",{todo:"BUG-FX-05"},()=>{
  const b=bundle("KWD",[],[],{});
  b.event.budgetMode="top_down";b.event.totalBudget=10.0015;
  assert.equal(computeTotals(b).plannedBase,10.002);
  assert.equal(unallocatedBudget(b),10.002);
});

test("FX-12 [BUG-FX-06] فرق مجموع الفاتورة يُقرّب لمنزلتين حتى للدينار",{todo:"BUG-FX-06"},()=>{
  assert.equal(totalGap([{amount:1.234}],1.237),0.003);
  assert.equal(linesSum([{amount:0.0005},{amount:0.0005}]),0.001);
});

test("FX-13 تغيير العملة الأساسية: سعر البند الجديد = القديم × المعامل", ()=>{
  // منطق EventSettings.changeBase: معامل = قيمة وحدة الأساس القديم بالجديد
  const factor=0.0817, oldRate=0.02508; // بند بالين في حدث بالريال، والأساس الجديد دينار
  const newRate=oldRate*factor;
  assert.equal(toBase(10000,newRate,"KWD"),20.49); // 10000 ين ≈ 250.8 ريال ≈ 20.490 دينار
  assert.equal(decimals(toBase(10000,newRate,"KWD"))<=3,true);
});
