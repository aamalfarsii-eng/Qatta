import {test} from "node:test";
import assert from "node:assert/strict";
import {amountRejected,partialAllowed,readEntry,refundPlan,signedAmount} from "../src/lib/itemEntry.ts";

test("empty and unusable amounts are refused, a named free item is not",()=>{
 assert.equal(amountRejected(null,"عشاء",false),true);
 assert.equal(amountRejected(Number.NaN,"عشاء",false),true);
 assert.equal(amountRejected(0,"  ",false),true);
 assert.equal(amountRejected(0,"دخول مجاني",false),false);
 assert.equal(amountRejected(25,"",false),false);
});

test("a refund needs a real amount, a name alone is not enough",()=>{
 assert.equal(amountRejected(null,"استرجاع",true),true);
 assert.equal(amountRejected(0,"استرجاع",true),true);
 assert.equal(amountRejected(40,"",true),false);
});

test("a refund is stored negative and reopens as a positive entry",()=>{
 assert.equal(signedAmount(40,true),-40);
 assert.equal(signedAmount(40,false),40);
 assert.equal(Object.is(signedAmount(0,false),0),true);
 assert.deepEqual(readEntry(-40),{amount:40,refund:true});
 assert.deepEqual(readEntry(40),{amount:40,refund:false});
 assert.deepEqual(readEntry(null),{amount:null,refund:false});
});

test("a refund never invents or lowers a plan",()=>{
 assert.equal(refundPlan(null,null),0);
 assert.equal(refundPlan(-40,null),0);
 assert.equal(refundPlan(null,500),500);
});

test("partial payment is offered only for a paid project expense",()=>{
 assert.equal(partialAllowed("project",true,false),true);
 assert.equal(partialAllowed("project",false,false),false);
 assert.equal(partialAllowed("project",true,true),false);
 assert.equal(partialAllowed("trip",true,false),false);
});
