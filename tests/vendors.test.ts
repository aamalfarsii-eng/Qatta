import { test } from "node:test";
import assert from "node:assert/strict";
import { checkVendor, findVendor, unprofiled, vendorFromRow, type Vendor } from "../src/lib/vendors.ts";

const v = (id: string, name: string): Vendor => ({ id, eventId: "E", name, kind: "contractor", phone: null, crNumber: null, note: "", rating: null });

test("checkVendor validates name, duplicates and phone", () => {
  const list = [v("1", "مؤسسة الإنشاءات")];
  assert.deepEqual(checkVendor({ name: " ", kind: "contractor", phone: "", crNumber: "", note: "", rating: null }, list), { error: "اكتب اسم الجهة", field: "name" });
  assert.deepEqual(checkVendor({ name: "مؤسسه الانشاءات", kind: "contractor", phone: "", crNumber: "", note: "", rating: null }, list), { error: "توجد جهة بنفس الاسم", field: "name" });
  assert.deepEqual(checkVendor({ name: "مؤسسه الانشاءات", kind: "contractor", phone: "", crNumber: "", note: "", rating: null }, list, "1").hasOwnProperty("fields"), true);
  (checkVendor({ name: "ورشة", kind: "supplier", phone: "555555555555", crNumber: "", note: "", rating: null }, list) as { field: string }).field === "phone" || assert.fail("phone");
  const ok = checkVendor({ name: "  ورشة   النجار ", kind: "supplier", phone: "0551234567", crNumber: " 1010 ", note: "", rating: 9 }, list);
  assert.ok("fields" in ok);
  assert.equal(ok.fields.name, "ورشة النجار");
  assert.equal(ok.fields.phone, "+966551234567");
  assert.equal(ok.fields.crNumber, "1010");
  assert.equal(ok.fields.rating, null);
  const ar = checkVendor({ name: "سباك", kind: "contractor", phone: "٠٥٥١٢٣٤٥٦٧", crNumber: "٥٤٣٤٥٦٧", note: "", rating: null }, list);
  assert.ok("fields" in ar); assert.equal(ar.fields.phone, "+966551234567"); assert.equal(ar.fields.crNumber, "5434567");
});

test("findVendor and unprofiled use spelling-insensitive keys", () => {
  const list = [v("1", "أبو فهد للسباكة")];
  assert.equal(findVendor(list, "ابو فهد للسباكه")?.id, "1");
  assert.deepEqual(unprofiled(list, ["ابو فهد للسباكه", "كهرباء الخليج", ""]), ["كهرباء الخليج"]);
});

test("vendorFromRow falls back to contractor for unknown kinds", () => {
  const r = vendorFromRow({ id: "x", event_id: "E", name: "س", kind: "weird", phone: null, cr_number: null, note: null, rating: 4 });
  assert.equal(r.kind, "contractor");
  assert.equal(r.rating, 4);
  assert.equal(r.note, "");
});
