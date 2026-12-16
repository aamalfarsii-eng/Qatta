import test from "node:test";
import assert from "node:assert/strict";
import {parseBill} from "../src/lib/billParse.ts";
test("Arabic and English total labels",()=>{
 for(const s of ["الإجمالي: ٤١٫٤٠ ر.س","الإجمالي شامل الضريبة 41.40 ر.س","41.40 ر.س الإجمالي","Total: 41.40 SAR"])assert.equal(parseBill(s).amount,41.4,s);
 for(const s of ["Total: 12:40","Total: 20/07/2025","إجمالي الضريبة 5.40"])assert.equal(parseBill(s).amount,null,s);
});
test("RTL table product",()=>{
 const r=parseBill("2 18.00 36.00 شاورما\n41.40 ر.س الإجمالي");
 assert.equal(r.products[0]?.name,"شاورما");
 assert.equal(r.products[0]?.price,"36.00");
});
test("OCR preserves a clear Arabic shop heading",()=>{
 assert.equal(parseBill("مطعم التجربة\nالإجمالي: 41.40 ريال","",true).vendor,"مطعم التجربة");
 assert.equal(parseBill("فاتورة ضريبية\nالإجمالي: 41.40 ريال","",true).vendor,null);
});
