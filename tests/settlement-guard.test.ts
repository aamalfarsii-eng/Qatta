import test from "node:test";
import assert from "node:assert/strict";
import {createEventBundle,createItem} from "../src/lib/factory.ts";
import {invalidSettlementItems} from "../src/lib/accounting.ts";
test("settlement needs an existing payer and an eligible recipient",()=>{
 const p={id:"p",displayName:"Owner",phoneNormalized:"",createdAt:""};
 const b=createEventBundle(p,{type:"trip",name:"trip",participants:[{name:"contact"}]});
 const item=createItem(b.event,{title:"hotel",categoryKey:"lodging",plannedAmount:400,actualAmount:350,status:"paid"});
 b.items=[item];
 item.paidByParticipantId="unknown";
 assert.equal(invalidSettlementItems(b).length,1);
 item.paidByParticipantId=b.participants[0].id;
 assert.equal(invalidSettlementItems(b).length,0);
 item.excludedParticipantIds=b.participants.map(p=>p.id);
 assert.equal(invalidSettlementItems(b).length,1);
});
