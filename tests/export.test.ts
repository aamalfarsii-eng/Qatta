import test from "node:test";
import assert from "node:assert/strict";
import {exportCsv} from "../src/lib/exportCsv.ts";
import {parseAmountInput,formatMoney} from "../src/lib/format.ts";
test("Arabic Excel export preserves quotes, commas, precision and signed amounts",()=>{
 assert.equal(exportCsv([['سفر, "جدة"',-1.123]]),'\uFEFF"سفر, ""جدة""",-1.123');
});
test("cells with formula prefixes stay text",()=>{
 for(const cell of ["=1+1"," +1","-2","\t@x","\u200f=1"])assert.ok(exportCsv([[cell]]).startsWith("\uFEFF\"'"));
});
test("amounts across locales",()=>{
 assert.equal(parseAmountInput("١٬٢٣٤٫٥٦٧"),1234.567);
 assert.equal(parseAmountInput("1.234,56"),1234.56);
 assert.equal(formatMoney(1.005,"KWD"),"1.005 د.ك");
 assert.equal(formatMoney(9,"JPY"),"9 ¥");
});
