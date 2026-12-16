import test from "node:test";
import assert from "node:assert/strict";
import { expiry, remaining, normalize } from "../src/lib/bills.ts";
import { parseExpenseText } from "../src/lib/parseExpense.ts";
import { simplifyDebts,splitCentsByWeight,toBase } from "../src/lib/accounting.ts";
test("paper ids and warranty boundaries",()=>{
 assert.equal(normalize("٢٠٢٦-ABC"),normalize("2026 abc"));
 assert.equal(expiry("2024-02-29",12),"2025-02-28");
 assert.equal(remaining("2026-01-01","2025-12-31"),1);
 assert.equal(remaining(""),null);
});
test("complete monetary tokens and unambiguous currency",()=>{
 for(const [s,v,c] of [["الإجمالي ١٬٢٣٤٫٥٦ ريال",1234.56,"SAR"],["Total 1.250 KWD",1.25,"KWD"],["50 ريال عماني",50,"OMR"],["Total 1.234,56 EUR",1234.56,"EUR"],["الإجمالي 50 USD",50,"USD"],["الإجمالي 50 SAR",50,"SAR"]] as const){
 const r=parseExpenseText(s);assert.equal(r.amount,v);assert.equal(r.currency,c)}
 assert.equal(parseExpenseText("50 SAR 100 USD").currency,null);
 assert.equal(toBase(1.235,1,"KWD"),1.235);
});
test("four transfers and conservation",()=>{
 const rows=[8,7,6,4,-15,-10].map((net,i)=>({participantId:String(i),net}));
 const result=simplifyDebts(rows);assert.equal(result.length,4);
 for(const t of result){rows[+t.fromParticipantId].net+=t.amount;rows[+t.toParticipantId].net-=t.amount}
 assert.ok(rows.every(r=>r.net===0));
 for(let n=1;n<=10000;n++){
 const shares=splitCentsByWeight(n,Array.from({length:n%9+1},(_,i)=>({id:String(i),weight:i%4+1})));
 assert.equal([...shares.values()].reduce((a,b)=>a+b,0),n)}
});
import {parseBill} from "../src/lib/billParse.ts";
import {paperNumber} from "../src/lib/bills.ts";
test("use paid amount and product lines, ignore unrelated digits",()=>{
 const b=parseBill("JARIR BOOKSTORE\nReceipt No: 1234 Date: 20-07-2025\nCABLE USB-C 1 139.00\nADAPTER POWER 1 99.00\nTotal (SAR) 2 0.00 238.00\nTotal Paid 238.00\nChange 0.00");
 assert.deepEqual([b.vendor,b.invoiceNumber,b.amount,b.currency,b.date,b.products.length],["مكتبة جرير",null,238,"SAR","2025-07-20",2]);
 const unknown=parseBill("9TWE5JI44X6D\n6");
 assert.equal(unknown.vendor,null);assert.equal(unknown.amount,null);assert.equal(unknown.date,null);
 assert.equal(parseBill("Total 15.00\nTotal 30.00").amount,null);
 assert.equal(parseBill("Total Paid\n238.00\nVAT 31.04", "",true).amount,238);
 assert.deepEqual([1,2,999,1000].map(paperNumber),["001","002","999","1000"]);
});
test("preserve full barcode and separate product warranties",()=>{
 const b=parseBill("Jarir Bookstore\nReceipt No: 5678 Date: 20-07-2025\nCABLE USB-C 1 139.00 139.00\nWarranty: 12 months\nADAPTER POWER 20W 1 99.00 99.00\nWarranty: 2 years\nTotal Paid SAR 238 . 00","000990075678250720.pdf");
 assert.equal(b.invoiceNumber,"000990075678250720");assert.equal(b.amount,238);
 assert.deepEqual(b.products.map(x=>x.until),["2026-07-20","2027-07-20"]);
 assert.equal(parseBill("JARIR BOOKSTORE\nReceipt No: 5678").invoiceNumber,null);
});
import {taxFields} from "../src/lib/qrBill.ts";
test("corroborate OCR and decode tax QR without guessing amounts",()=>{
 const lines="Jarir Bookstore\nVAT Summary\n115 00\n100.00\n15.00\n115.00";
 assert.equal(parseBill(lines,"",true).amount,115);
 assert.equal(parseBill(lines.replace("15.00\n115","16.00\n115"),"",true).amount,null);
 const code=Buffer.concat(["Store","300000000000003","2025-07-20T12:00:00","115.00","15.00"].map((s,i)=>Buffer.concat([Buffer.from([i+1,Buffer.byteLength(s)]),Buffer.from(s)]))).toString("base64");
 assert.equal(taxFields(code)?.amount,115);assert.equal(taxFields("noise"),null)
});
test("bilingual warranty rows do not include the total or returns clauses",()=>{
 const b=parseBill("JARIR BOOKSTORE\nStore ID: 00099 Register No.: 007 Receipt No.: 5678 Date: 20-07-2025\n000990075678250720\nCABLE USB 1 35.00 35.00 0.00 35.00 S\n12-TEST001 - 12 شهر ضمان جرير\nADAPTER 20W 1 15.00 15.00 0.00 15.00 S\n12-TEST002 - Serial # EXAMPLE018 Warranty: 12 months ضمان جرير\n)SAR( الاجمالي Total 2 0.00 50.00\nTotal Paid 50.00\nTerms and Conditions\nAmount paid within 3");
 assert.equal(b.amount,50);assert.equal(b.receipt,"5678");
 assert.deepEqual(b.products.map(p=>[p.sku,p.serial,p.price,p.until]),[["12-TEST001","","35.00","2026-07-20"],["12-TEST002","EXAMPLE018","15.00","2026-07-20"]]);
});
import {productLabel} from "../src/lib/productLabel.ts";
test("Arabic labels retain model specifications",()=>{
 assert.equal(productLabel("CABLE USB-C TO C 240W 2M WH"),"كيبل USB-C إلى USB-C 240 واط 2 متر أبيض");
 assert.equal(productLabel("ADAPTER POWER 20W USB-C"),"شاحن 20 واط USB-C");
 assert.equal(productLabel("ADAPTER POWER 20W USB-C","MUVT3ZEA"),"شاحن آبل 20 واط USB-C");
 assert.equal(productLabel("Custom SKU-44"),"Custom SKU-44");
});
