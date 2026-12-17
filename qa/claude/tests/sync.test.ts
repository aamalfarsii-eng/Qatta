// منطق اختيار أحدث نسخة في مزامنة أرشيف الفواتير (autoBills.ts:13-23) بأسماء ملفات وهمية
import test from "node:test";
import assert from "node:assert/strict";
import {versions} from "../../../src/lib/autoBills.ts";

test("SYN-01 الأحدث يفوز، والحذف يفوز عند تساوي الوقت", ()=>{
  const v=versions(["2026-ABCDEFG-1700000000000.hsb","2026-ABCDEFG-1700000005000.hsb","2026-HJKLMNP-1700000000000.hsb","2026-HJKLMNP-1700000000000.del"]);
  assert.equal(v.get("2026-ABCDEFG")!.updated,1700000005000);
  assert.equal(v.get("2026-HJKLMNP")!.deleted,true);
});

test("SYN-02 أسماء ملفات غريبة أو ناقصة تُتجاهل", ()=>{
  const v=versions(["2026-abcdefg-1700000000000.hsb","2026-ABCDEFG-17.hsb","notes.txt","2026-ABCDEFG-1700000000000.hsb.bak"]);
  assert.equal(v.size,0);
});

test("SYN-03 [BUG-SYN-01] نفس الفاتورة المرفوعة من جهازين تبقى نسختين في السحابة",{todo:"BUG-SYN-01"},()=>{
  // كل رفع يأخذ رقمًا عشوائيًا جديدًا (bills.ts:24)، ولا شيء في المزامنة يقارن المحتوى أو رقم الفاتورة
  const v=versions(["2026-AAAAAAA-1700000000000.hsb","2026-BBBBBBB-1700000003000.hsb"]);
  assert.equal(v.size,1,"المزامنة احتفظت بـ "+v.size+" نسخة");
});

test("SYN-04 ملاحظة: الأحدث يُحدد بساعة الجهاز، فتعديل على جهاز ساعته متأخرة يُمسح بصمت", ()=>{
  // تعديل حقيقي أحدث (جهاز ساعته متأخرة 10 ثوانٍ) يخسر أمام تعديل أقدم
  const v=versions(["2026-ABCDEFG-1700000010000.hsb","2026-ABCDEFG-1700000005000.hsb"]);
  assert.equal(v.get("2026-ABCDEFG")!.updated,1700000010000);
});
