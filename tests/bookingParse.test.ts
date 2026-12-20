import test from "node:test";
import assert from "node:assert/strict";
import {applyBookingFill,legTitle,normalizeBooking} from "../src/lib/bookingParse.ts";
import {bookingsOn,cityOn,cityRoute,expandLegs,mergeLegBookings,ticketRoute,stripMarks} from "../src/lib/bookings.ts";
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
 // التذكرة حجز واحد: من إقلاع أول مسار إلى وصول آخر مسار
 assert.equal(f.patch.fromCity,"Montreal");assert.equal(f.patch.city,"Montreal");
 assert.equal(f.patch.startDate,"2006-05-04");assert.equal(f.patch.endDate,"2006-05-22");assert.equal(f.patch.endTime,"17:50");
 assert.equal(f.amount,"809.39");assert.equal(f.currency,"CAD");assert.equal(f.unsupportedCurrency,null);
 assert.equal(f.legs[0].flightNumber,"WK2200");
 const first=applyBookingFill({...blank,id:"a"},f);
 const ticket={...first,itemId:"item1",legs:f.legs};
 assert.equal(stripMarks(ticketRoute(f.legs)),"Montreal ← Frankfurt ← Amsterdam · Munich ← Montreal");
 // في اليومية كل مسار موعد بتاريخه، والحجز نفسه واحد
 const days=expandLegs([ticket]);
 assert.deepEqual(days.map(b=>[b.startDate,b.startTime,stripMarks(b.title)]),[["2006-05-04","17:15","Montreal ← Frankfurt · WK2200"],["2006-05-05","07:50","Frankfurt ← Amsterdam · WK2495"],["2006-05-22","15:30","Munich ← Montreal · WK2293"]]);
 assert.ok(days.every(b=>b.itemId==="item1"));
 assert.deepEqual(bookingsOn([ticket],"2006-05-05").map(x=>stripMarks(x.booking.title)),["Frankfurt ← Amsterdam · WK2495"]);
 assert.equal(cityOn([ticket],"2006-05-10"),"Amsterdam");
 assert.deepEqual(cityRoute([ticket]),["Montreal","Frankfurt","Amsterdam","Munich","Montreal"]);
 assert.equal(stripMarks(legTitle(f.legs[2])),"Munich ← Montreal · WK2293");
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

test("تذكرة قديمة انحفظت حجزًا لكل مسار تنجمع حجزًا واحدًا بمساراته وسعره",()=>{
 const leg=(id:string,from:string,to:string,d:string,t:string,extra={})=>({...blank,id,kind:"flight" as const,title:from+" ← "+to,fromCity:from,city:to,startDate:d,startTime:t,confirmation:"ab12",provider:"Saudia",itemId:"item1",...extra});
 const hotel={...blank,id:"h",kind:"hotel" as const,title:"فندق",city:"لندن",startDate:"2027-01-02",endDate:"2027-01-05"};
 const list=[leg("c","لندن","الرياض","2027-01-05","20:00",{itemId:null}),leg("a","الرياض","دبي","2027-01-01","08:00"),hotel,leg("b","دبي","لندن","2027-01-01","13:00",{confirmation:"AB12"})];
 const m=mergeLegBookings(list);
 assert.equal(m.length,2);
 const t=m.find(b=>b.kind==="flight")!;
 assert.equal(t.id,"a");assert.equal(t.itemId,"item1");
 assert.equal(stripMarks(t.title),"الرياض ← دبي ← لندن ← الرياض");
 assert.equal(t.legs?.length,3);assert.equal(t.startDate,"2027-01-01");assert.equal(t.endDate,"2027-01-05");assert.equal(t.city,"الرياض");
 // رقم حجز مختلف أو بدون رقم ما ينجمع
 assert.equal(mergeLegBookings([leg("x","أ","ب","2027-01-01","08:00"),leg("y","ب","ج","2027-01-02","08:00",{confirmation:"ZZ"})]).length,2);
 assert.equal(mergeLegBookings([leg("x","أ","ب","2027-01-01","08:00",{confirmation:null}),leg("y","ب","ج","2027-01-02","08:00",{confirmation:null})]).length,2);
 assert.deepEqual(mergeLegBookings([hotel]),[hotel]);
});

test("سهم المسار يتجه صح في الواجهة العربية، واسم التذكرة يصير مسارها كاملًا",async()=>{
 const {legLabel,ticketRoute,bookingTitle,ROUTE_SEP,stripMarks}=await import("../src/lib/bookings.ts");
 const legs=[{fromCity:"Montreal",city:"Frankfurt",startDate:"2006-05-04",startTime:"17:15",endDate:"2006-05-05",endTime:"06:30",flightNumber:"WK2200"},{fromCity:"Frankfurt",city:"Amsterdam",startDate:"2006-05-05",startTime:"07:50",endDate:null,endTime:"09:00",flightNumber:null},{fromCity:"Munich",city:"Montreal",startDate:"2006-05-22",startTime:"15:30",endDate:null,endTime:"17:50",flightNumber:"WK2293"}];
 // علامة اتجاه من اليمين لليسار في البداية وحول كل سهم
 assert.ok(legLabel(legs[0]).startsWith("\u200F"));
 assert.ok(ticketRoute(legs).includes(ROUTE_SEP));
 const b={id:"x",kind:"flight" as const,title:"Munich ← Montreal",city:"Montreal",fromCity:"Munich",startDate:"2006-05-04",startTime:null,endDate:null,endTime:null,confirmation:null,provider:null,notes:null,attachment:null,itemId:null,legs};
 assert.equal(stripMarks(bookingTitle(b)),"Montreal ← Frankfurt ← Amsterdam · Munich ← Montreal");
 assert.equal(bookingTitle({...b,title:"Montreal ← Frankfurt ← Amsterdam · Munich ← Montreal"}),ticketRoute(legs));
 assert.equal(bookingTitle({...b,title:"رحلة كندا"}),"رحلة كندا");
 assert.equal(bookingTitle({...b,legs:null,title:"Munich ← Montreal"}),"Munich ← Montreal");
});

test("الصالة ما تقطع المسار: Frankfurt (FRA) ثم Frankfurt (FRA) T1",async()=>{
 const {ticketRoute,stripMarks}=await import("../src/lib/bookings.ts");
 const L=(a:string,b:string)=>({fromCity:a,city:b,startDate:"2006-05-04",startTime:null,endDate:null,endTime:null,flightNumber:null});
 assert.equal(stripMarks(ticketRoute([L("YUL","Frankfurt (FRA)"),L("Frankfurt (FRA) T1","AMS"),L("MUC T2","YUL")])),"YUL ← Frankfurt (FRA) ← AMS · MUC T2 ← YUL");
});
