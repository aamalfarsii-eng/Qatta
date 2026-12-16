// استخراج الفواتير من ملفات PDF وهمية (عربي وإنجليزي) والباركود والرمز الضريبي والترجمة والتكرار
import test from "node:test";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {parseBill} from "../../../src/lib/billParse.ts";
import {taxFields} from "../../../src/lib/qrBill.ts";
import {productLabel} from "../../../src/lib/productLabel.ts";
import {numberForBill} from "../../../src/lib/bills.ts";
import {pdfText} from "./pdfText.ts";

const pdf=(f:string)=>fileURLToPath(new URL("../fixtures/pdf/"+f,import.meta.url));
const read=async(f:string)=>parseBill(await pdfText(pdf(f)),f);

test("BIL-01 فاتورة PDF إنجليزية: المتجر والتاريخ والمبلغ والرقم والمنتجات", async()=>{
  const r=await read("en_basic.pdf");
  assert.equal(r.vendor,"Demo Coffee House");assert.equal(r.date,"2026-11-10");
  assert.equal(r.amount,48.3);assert.equal(r.currency,"SAR");assert.equal(r.invoiceNumber,"INV-2026-0042");
  assert.deepEqual(r.products.map(p=>[p.name,p.price]),[["Latte","30.00"],["Croissant","12.00"]]);
});

test("BIL-02 فاتورة جرير وهمية: الباركود 18 رقم يصير رقم الفاتورة، ورقم الإيصال، والضمان 12 شهر", async()=>{
  const r=await read("jarir_mock.pdf");
  assert.equal(r.vendor,"مكتبة جرير");assert.equal(r.invoiceNumber,"001230456789261110");assert.equal(r.receipt,"6789");
  assert.equal(r.amount,79);assert.equal(r.products[0].sku,"25-MUVT3ZEA");assert.equal(r.products[0].until,"2027-11-10");
});

test("BIL-03 باركود جرير لا يُقبل إذا خالف تاريخه تاريخ الفاتورة", ()=>{
  const r=parseBill("Jarir Bookstore\nDate: 2026-11-11\n001230456789261110\nTotal Paid 79.00 SAR");
  assert.equal(r.invoiceNumber,null);assert.equal(r.date,"2026-11-11");
});

test("BIL-04 باركود جرير من اسم الملف يُقبل فقط مع رقم المتجر والكاشير", ()=>{
  const ok=parseBill("Jarir Bookstore\nStore ID : 00123\nRegister No. : 045\nTotal Paid 79.00 SAR","001230456789261110.pdf");
  assert.equal(ok.invoiceNumber,"001230456789261110");
  const bad=parseBill("Jarir Bookstore\nStore ID : 00999\nRegister No. : 045\nTotal Paid 79.00 SAR","001230456789261110.pdf");
  assert.equal(bad.invoiceNumber,null);
});

test("BIL-05 الدينار الكويتي بثلاث خانات والين بلا كسور من PDF", async()=>{
  const k=await read("kwd.pdf");assert.equal(k.amount,12.345);assert.equal(k.currency,"KWD");
  const j=await read("jpy.pdf");assert.equal(j.amount,1500);assert.equal(j.currency,"JPY");
});

test("BIL-06 [BUG-BIL-01] سطر الإجمالي بعده نقطتان (Total: أو الإجمالي:) يضيع المبلغ",{todo:"BUG-BIL-01"},()=>{
  assert.equal(parseBill("Shop A\nDate: 2026-11-10\nTotal: 48.30 SAR").amount,48.3);
});

test("BIL-07 [BUG-BIL-01] PDF عربي بسطر «الإجمالي: 41.40 ر.س» يرجع بلا مبلغ",{todo:"BUG-BIL-01"},async()=>{
  const r=await read("ar_inline.pdf");
  assert.equal(r.vendor,"مطعم التجربة");assert.equal(r.invoiceNumber,"7782");
  assert.equal(r.amount,41.4);
});

test("BIL-08 [BUG-BIL-02] PDF عربي بتنسيق يمين لليسار (العنوان يمين والمبلغ يسار) يرجع بلا مبلغ ولا منتجات",{todo:"BUG-BIL-02"},async()=>{
  const r=await read("ar_rtl.pdf");
  assert.equal(r.amount,41.4,"المبلغ");
  assert.ok(r.products.some(p=>p.name==="شاورما"),"المنتجات: "+JSON.stringify(r.products));
});

test("BIL-09 [BUG-BIL-03] «الإجمالي شامل الضريبة» يُستبعد لأن السطر فيه كلمة ضريبة",{todo:"BUG-BIL-03"},()=>{
  assert.equal(parseBill("مطعم التجربة\nالإجمالي شامل الضريبة 41.40 ر.س").amount,41.4);
});

test("BIL-10 الأرقام الهندية العربية في التاريخ تُقرأ", async()=>{
  const r=await read("ar_indic.pdf");
  assert.equal(r.date,"2026-11-10");assert.equal(r.currency,"SAR");
});

test("BIL-11 [BUG-BIL-04] اسم متجر من كلمتين بعده دولة يُقرأ كاسم الدولة فقط",{todo:"BUG-BIL-04"},async()=>{
  const r=await read("kwd.pdf");
  assert.equal(r.vendor,"Demo Store Kuwait");
});

test("BIL-12 الرمز الضريبي (TLV) باسم بائع عربي يُفك صحيحًا", ()=>{
  const tlv=(tag:number,v:string)=>{const b=new TextEncoder().encode(v);return [tag,b.length,...b]};
  const bytes=[...tlv(1,"مطعم التجربة"),...tlv(2,"300000000000003"),...tlv(3,"2026-11-10T14:30:00Z"),...tlv(4,"41.40"),...tlv(5,"5.40")];
  const b64=btoa(String.fromCharCode(...bytes));
  assert.deepEqual(taxFields(b64),{vendor:"مطعم التجربة",amount:41.4,date:"2026-11-10"});
  const bad=[...tlv(1,"X"),...tlv(2,"123"),...tlv(3,"2026-11-10"),...tlv(4,"1"),...tlv(5,"0")];
  assert.equal(taxFields(btoa(String.fromCharCode(...bad))),null,"رقم ضريبي ناقص");
});

test("BIL-13 ترجمة أسماء المنتجات", ()=>{
  assert.equal(productLabel("APPLE CABLE USB-C TO C 1M WH"),"كيبل آبل USB-C إلى USB-C 1 متر أبيض");
  assert.equal(productLabel("شاحن"),"شاحن");
  assert.equal(productLabel("APPLE IPAD AIR 11"),"APPLE IPAD AIR 11","أنواع خارج القائمة تبقى بالإنجليزي");
});

test("BIL-14 [BUG-BIL-05] رفع نفس الفاتورة مرتين لنفس الحدث لا يُكتشف (نسخة من منطق DestinationReview.tsx:14,27)",{todo:"BUG-BIL-05"},async()=>{
  const items:{notes:string}[]=[];
  for(const f of ["en_basic.pdf","en_basic_copy.pdf"]){
    await read(f);
    const marker="فاتورة · "+numberForBill(); // كل رفع جديد يأخذ رقمًا عشوائيًا جديدًا
    const warned=items.some(i=>i.notes===marker);
    if(f==="en_basic_copy.pdf")assert.equal(warned,true,"لم يظهر تنبيه التكرار");
    items.push({notes:marker});
  }
});
