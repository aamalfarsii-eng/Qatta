import test from "node:test";
import assert from "node:assert/strict";
import {createEventBundle,createItem} from "../src/lib/factory.ts";
import {carryInto} from "../src/lib/monthly.ts";
import {computeTransfers,money} from "../src/lib/accounting.ts";
test("monthly shared fund carries a single fils to the next month",()=>{
 const b=createEventBundle({id:"owner",displayName:"abc",phoneNormalized:"",createdAt:""},{name:"test",type:"monthly",baseCurrency:"KWD",participants:[{name:"b"}]});
 b.event.months=["2026-01","2026-02"].map(key=>({key,status:"open",closedAt:null,closedBy:null}));
 b.items=[createItem(b.event,{monthKey:"2026-01",title:"bill",categoryKey:"supplies",status:"paid",actualAmount:0.002,paidByParticipantId:b.participants[0].id})];
 assert.equal(computeTransfers(b)[0]?.amount,.001);
 assert.equal(carryInto(b,"2026-02")[b.participants[1].id],-.001);
});
test("JPY, SAR and KWD use different minor units",()=>{
 assert.equal(money("JPY").toCents(101),101);
 assert.equal(money("SAR").toCents(101),10100);
 assert.equal(money("KWD").toCents(101.001),101001);
});
import {toBase} from "../src/lib/accounting.ts";
import {defaultRate} from "../src/lib/factory.ts";
test("exact decimal currency conversion and small cross rates",()=>{
 assert.equal(toBase(0.58,3.75,"SAR"),2.18);
 assert.equal(toBase(-0.58,3.75,"SAR"),-2.18);
 assert.equal(toBase(0.813,2.5,"KWD"),2.033);
 assert.equal(toBase(1.0049999999999997,1,"SAR"),1);
 assert.equal(toBase(1.005,1,"SAR"),1.01);
 assert.equal(toBase(0.5,1,"JPY"),1);
 assert.ok(Math.abs(defaultRate("JPY","KWD")-0.0020492)<0.0000001);
});
