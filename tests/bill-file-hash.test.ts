import test from "node:test";
import assert from "node:assert/strict";
import {duplicateGroups,fileHash,sameFile,type Bill} from "../src/lib/bills.ts";
import {receiptMarker,sameReceipt} from "../src/lib/receiptReview.ts";

const bill=(over:Partial<Bill>={}):Bill=>({id:"2026-AAAAAAA",vendor:"مطعم",ref:"",date:"2026-12-01",amount:"50",currency:"SAR",folder:"",notes:"",products:[],filename:"a.pdf",updated:1,...over});

test("the same bytes hash the same, different bytes do not",async()=>{
 const a=await fileHash(new Blob(["receipt"])),b=await fileHash(new Blob(["receipt"])),c=await fileHash(new Blob(["receipt 2"]));
 assert.match(a,/^[0-9a-f]{64}$/);assert.equal(a,b);assert.notEqual(a,c);
});
test("a bill without a reference number is recognised by its file",async()=>{
 const hash=await fileHash(new Blob(["x"]));
 const first=bill({hash}),second=bill({id:"2026-BBBBBBB",hash});
 assert.ok(sameFile(first,second));
 assert.ok(sameReceipt(await receiptMarker(first,"event-1"),await receiptMarker(second,"event-1")));
 assert.ok(!sameReceipt(await receiptMarker(first,"event-1"),await receiptMarker(second,"event-2")),"marker stays per destination");
});
test("bills without a file hash are never matched on emptiness",async()=>{
 assert.ok(!sameFile(bill(),bill({id:"2026-BBBBBBB"})));
 assert.ok(!sameReceipt(await receiptMarker(bill(),"e"),await receiptMarker(bill({id:"2026-BBBBBBB"}),"e")));
});
test("two devices uploading one file are listed once for review, and nothing is merged",()=>{
 const rows=[bill({hash:"a".repeat(64)}),bill({id:"2026-BBBBBBB",hash:"a".repeat(64),vendor:"قراءة مختلفة",amount:""}),bill({id:"2026-CCCCCCC"})];
 const groups=duplicateGroups(rows);
 assert.equal(groups.length,1);assert.equal(groups[0].length,2);assert.equal(rows.length,3);
});
test("a pair matching both by file and by reference appears in one group only",()=>{
 const h="b".repeat(64);
 const rows=[bill({ref:"123",hash:h}),bill({id:"2026-BBBBBBB",ref:"123",hash:h})];
 assert.equal(duplicateGroups(rows).length,1);
});
