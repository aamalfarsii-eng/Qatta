import test from "node:test";
import assert from "node:assert/strict";
import {decodeZatcaQr} from "../src/lib/zatcaQr.ts";

const tlv=(fields:[number,string|Uint8Array][])=>{
 const parts:number[]=[];
 for(const [t,v] of fields){const b=typeof v==="string"?new TextEncoder().encode(v):v;parts.push(t);if(b.length>127){parts.push(0x81,b.length)}else parts.push(b.length);parts.push(...b)}
 return Buffer.from(parts).toString("base64");
};

test("رمز الفاتورة الضريبية: اسم عربي والتاريخ والإجمالي والضريبة",()=>{
 const q=tlv([[1,"بنده للتجزئة"],[2,"310122393500003"],[3,"2026-12-15T18:42:10Z"],[4,"115.00"],[5,"15.00"]]);
 assert.deepEqual(decodeZatcaQr(q),{seller:"بنده للتجزئة",vatNumber:"310122393500003",timestamp:"2026-12-15T18:42:10Z",date:"2026-12-15",total:115,vat:15});
});

test("المرحلة الثانية: حقول توقيع طويلة بعد الخمسة لا تكسر القراءة",()=>{
 const sig=new Uint8Array(200).fill(7);
 const q=tlv([[1,"Jarir"],[2,"300000000000003"],[3,"2026-12-01T09:00:00"],[4,"2,499.00"],[5,"325.96"],[6,"hash"],[7,sig],[8,sig]]);
 const r=decodeZatcaQr(q)!;
 assert.equal(r.seller,"Jarir");assert.equal(r.total,2499);assert.equal(r.date,"2026-12-01");
});

test("نص ليس فاتورة يُرفض",()=>{
 assert.equal(decodeZatcaQr("https://example.com/menu"),null);
 assert.equal(decodeZatcaQr(tlv([[1,"x"],[2,"123"],[3,"2026-01-01"],[4,"10"]])),null);
 assert.equal(decodeZatcaQr(Buffer.from([1,50,65]).toString("base64")+"AAAAAAAAAAAAAAAA"),null);
});
