import test from "node:test";
import assert from "node:assert/strict";
import {receiptMarker,receiptLimit,sameReceipt} from "../src/lib/receiptReview.ts";
test("re-uploaded bills, distinct events, partial imports and old references",async()=>{
 const bill={id:"A",vendor:"متجر",ref:"٠٠١٢",date:"2026-12-16"};
 const a=await receiptMarker(bill,"event");
 const b=await receiptMarker({...bill,id:"B",ref:"0012"},"event");
 const items=[{currency:"SAR",notes:a,actualAmount:139}];
 assert.equal(receiptLimit(items,b,"SAR",238,[238]).exceeds,true);
 assert.equal(receiptLimit(items,b,"SAR",238,[99]).exceeds,false);
 assert.equal(sameReceipt("فاتورة · A",a),true);
 assert.equal(sameReceipt(a,await receiptMarker({...bill,id:"B"},"other")),false);
 assert.equal(sameReceipt(a,await receiptMarker({...bill,id:"B",ref:""},"event")),false);
});
