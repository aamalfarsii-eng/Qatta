import test from "node:test";
import assert from "node:assert/strict";
import {applyBookingFill,normalizeBooking} from "../src/lib/bookingParse.ts";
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
