import test from "node:test";
import assert from "node:assert/strict";
import {receiptSummary} from "../src/lib/receiptReview.ts";
test("default phase, individual override and explicit unassigned",()=>{
 const rows=[{amount:139},{amount:99,phaseId:"b"}];
 assert.equal(receiptSummary(rows,"SAR",238,"a").mixed,true);
 assert.equal(receiptSummary(rows,"SAR",238,"b").mixed,false);
 assert.equal(receiptSummary([{amount:99,phaseId:""}],"SAR",238,"b").phase,"");
 assert.equal(receiptSummary(rows.slice(0,1),"SAR",238).gap,99);
});
test("currency precision for invoice basket",()=>{
 assert.equal(receiptSummary([{amount:1.001},{amount:2.002}],"KWD",3.004).gap,.001);
 assert.equal(receiptSummary([{amount:150},{amount:220}],"JPY",370).sum,370);
 assert.equal(receiptSummary([{amount:.1},{amount:.2}],"SAR",.3).gap,0);
});
import {receiptLimit} from "../src/lib/receiptReview.ts";
test("existing receipt amounts limit re-import in the same destination",()=>{
 const items=[{currency:"SAR",notes:"x",actualAmount:139}];
 assert.equal(receiptLimit(items,"x","SAR",238,[99]).exceeds,false);
 assert.equal(receiptLimit(items,"x","SAR",238,[139]).exceeds,true);
 assert.equal(receiptLimit(items,"y","SAR",238,[238]).exceeds,false);
});
