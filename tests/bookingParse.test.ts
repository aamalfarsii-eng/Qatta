import test from "node:test";
import assert from "node:assert/strict";
import {applyBookingFill,extraLegBookings,legTitle,normalizeBooking} from "../src/lib/bookingParse.ts";
import type {Booking} from "../src/types/budget.ts";

const blank:Booking={id:"b",kind:"hotel",title:"",city:"",fromCity:null,startDate:"2027-01-01",startTime:null,endDate:null,endTime:null,confirmation:null,provider:null,notes:null,attachment:null,itemId:null};

test("طيران: كل الخانات المكتوبة تتعبى، والمسافرون والحالة في الملاحظات",()=>{
 const f=normalizeBooking({kind:"flight",title:"رحلة الرياض جدة SV1020",provider:"السعودية",confirmation:" abc12x ",fromCity:"الرياض",city:"جدة",startDate:"2027-02-10",startTime:"7:05",endDate:"2027-02-10",endTime:"08:40 AM",travelers:["Ahmed Ali","Sara Ali","Ahmed Ali"],status:"مؤكد",price:845.5,currency:"sar",details:"الدرجة الاقتصادية · حقيبة 23 كجم"});
 assert.equal(f.patch.kind,"flight");
 assert.equal(f.patch.confirmation,"ABC12X");
 assert.equal(f.patch.startTime,"07:05");
 assert.equal(f.patch.endTime,"08:40");
 assert.equal(f.patch.fromCity,"الرياض");
 assert.equal(f.amount,"845.5");
 assert.equal(f.currency,"SAR");
 assert.match(f.patch.notes!,/المسافرون: Ahmed Ali، Sara Ali/);
 assert.match(f.patch.notes!,/الحالة: مؤكد/);
 assert.match(f.patch.notes!,/حقيبة 23/);
 assert.ok(["title","provider","confirmation","city","startDate","endDate","notes","amount"].every(k=>f.filled.includes(k)));
 const d=applyBookingFill({...blank},f);
 assert.equal(d.kind,"flight");assert.equal(d.city,"جدة");
});

test("فندق: تاريخ خروج قبل الدخول يُتجاهل، والأرقام العربية تتحول، ولا مدينة مغادرة",()=>{
 const f=normalizeBooking({kind:"hotel",title:"فندق المطل",provider:null,confirmation:"٤٥٦٧٨",fromCity:"الرياض",city:"أبها",startDate:"٢٠٢٧-٠٣-٠٥",endDate:"2027-03-01",travelers:[],status:null,price:0,currency:"XX",details:null});
 assert.equal(f.patch.confirmation,"45678");
 assert.equal(f.patch.startDate,"2027-03-05");
 assert.equal(f.patch.endDate,undefined);
 assert.equal(f.amount,"");assert.equal(f.currency,null);
 const d=applyBookingFill({...blank,kind:"flight",fromCity:"x"},f);
 assert.equal(d.kind,"hotel");assert.equal(d.fromCity,null);
});

test("تاريخ غير حقيقي ووقت خاطئ لا يتعبون، ولا شيء يتعبى من مستند فاضي",()=>{
 const f=normalizeBooking({startDate:"2027-02-30",startTime:"25:00"});
 assert.equal(f.patch.startDate,undefined);assert.equal(f.patch.startTime,undefined);
 assert.deepEqual(normalizeBooking({}).filled,[]);
});

test("تذكرة بثلاث مسارات وعملة CAD: كل المسارات تنقرى، والسعر بعملته",()=>{
 const supported=["SAR","USD","CAD"];
 const f=normalizeBooking({kind:"flight",title:"Montreal Amsterdam",provider:"WikiAirlines",confirmation:"wxikxi",price:809.39,currency:"CAD",travelers:["JONES/JOHN"],
  legs:[
   {fromCity:"Montreal",toCity:"Frankfurt",departDate:"2006-05-04",departTime:"17:15",arriveDate:"2006-05-05",arriveTime:"06:30",flightNumber:"wk2200"},
   {fromCity:"Frankfurt",toCity:"Amsterdam",departDate:"2006-05-05",departTime:"07:50",arriveDate:"2006-05-05",arriveTime:"09:00",flightNumber:"WK2495"},
   {fromCity:"Munich",toCity:"Montreal",departDate:"2006-05-22",departTime:"15:30",arriveDate:"2006-05-22",arriveTime:"17:50",flightNumber:"WK2293"},
  ]},undefined,supported);
 assert.equal(f.legs.length,3);
 assert.equal(f.patch.fromCity,"Montreal");assert.equal(f.patch.city,"Frankfurt");
 assert.equal(f.patch.startDate,"2006-05-04");assert.equal(f.patch.endDate,"2006-05-05");
 assert.equal(f.amount,"809.39");assert.equal(f.currency,"CAD");assert.equal(f.unsupportedCurrency,null);
 assert.equal(f.legs[0].flightNumber,"WK2200");
 const first=applyBookingFill({...blank,id:"a"},f);
 let n=0;const extra=extraLegBookings({...first,itemId:"item1"},f.legs,()=>"x"+(++n));
 assert.equal(extra.length,2);
 assert.deepEqual(extra.map(b=>[b.fromCity,b.city,b.startDate,b.kind,b.confirmation,b.itemId]),[["Frankfurt","Amsterdam","2006-05-05","flight","WXIKXI","item1"],["Munich","Montreal","2006-05-22","flight","WXIKXI","item1"]]);
 assert.equal(legTitle(f.legs[2]),"Munich ← Montreal · WK2293");
});

test("رمز العملة يتحول لرمزها الدولي، والعملة غير المدعومة ما تعبّي المبلغ بعملة غلط",()=>{
 assert.equal(normalizeBooking({price:50,currency:"€"}).currency,"EUR");
 assert.equal(normalizeBooking({price:50,currency:"ريال"}).currency,"SAR");
 const f=normalizeBooking({price:300,currency:"MAD"},undefined,["SAR","USD"]);
 assert.equal(f.amount,"");assert.equal(f.unsupportedCurrency,"MAD");assert.equal(f.currency,null);
 assert.ok(!f.filled.includes("amount"));
 const one=normalizeBooking({kind:"flight",legs:[{fromCity:"الرياض",toCity:"جدة",departDate:"2027-01-01"}]});
 assert.equal(one.legs.length,0);assert.equal(one.patch.city,"جدة");
});
