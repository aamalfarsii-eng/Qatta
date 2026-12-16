import test from "node:test";
import assert from "node:assert/strict";
import {createEventBundle,createItem,copyEventPlan} from "../src/lib/factory.ts";
test("trip template excludes private data, actual payments and original IDs",()=>{
 const p={id:"p",displayName:"Owner",phoneNormalized:"",createdAt:""};
 const b=createEventBundle(p,{type:"trip",name:"trip",participants:[{name:"contact"}]});
 b.items=[createItem(b.event,{title:"hotel",categoryKey:"lodging",plannedAmount:400,actualAmount:350,notes:"private",status:"paid"})];
 const n=copyEventPlan(p,b,"new");
 assert.equal(n.items[0].actualAmount,null);assert.equal(n.items[0].notes,null);
 assert.equal(n.items[0].plannedAmount,400);assert.equal(n.participants.length,1);
 assert.notEqual(n.event.shareToken,b.event.shareToken);assert.notEqual(b.items[0].id,n.items[0].id);
 assert.throws(()=>copyEventPlan({...p,id:"x"},b,"new"));
});
