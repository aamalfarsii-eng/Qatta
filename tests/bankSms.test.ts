import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBankSms } from "../src/lib/bankSms.ts";

test("شراء بنقاط البيع: مصروف والتاجر والمبلغ والتاريخ، والرصيد ما ينحسب", () => {
  const r = parseBankSms("شراء عبر نقاط البيع\nبطاقة: 4321;مدى-أبل باي\nمبلغ: SAR 245.50\nلدى: BANDA\nفي: 2027-01-01 13:22\nالرصيد: 9,870.25 SAR");
  assert.equal(r.direction, "out");
  assert.equal(r.amount, 245.5);
  assert.equal(r.party, "BANDA");
  assert.equal(r.date, "2027-01-01");
  assert.equal(r.label, "شراء عبر نقاط البيع");
});

test("حوالة واردة: دخل والمرسل", () => {
  const r = parseBankSms("حوالة واردة محلية\nمن: أحمد محمد العلي\nمبلغ: 5,000.00 SAR\nإلى: **1234\nفي: 01/01/27 10:05");
  assert.equal(r.direction, "in");
  assert.equal(r.amount, 5000);
  assert.equal(r.party, "أحمد محمد العلي");
  assert.equal(r.date, "2027-01-01");
});

test("إيداع راتب", () => {
  const r = parseBankSms("إيداع راتب\nالمبلغ: SAR 12000\nحساب: ***5566\nالرصيد: SAR 15400");
  assert.equal(r.direction, "in");
  assert.equal(r.amount, 12000);
});

test("شراء إنترنت يكتب التاجر بعد من", () => {
  const r = parseBankSms("شراء انترنت\nبطاقة: 9988\nمن: AMAZON\nمبلغ: 89 SAR\n2026-12-30");
  assert.equal(r.direction, "out");
  assert.equal(r.party, "AMAZON");
  assert.equal(r.amount, 89);
});

test("رسالة إنجليزية في سطر واحد", () => {
  const r = parseBankSms("Purchase of SAR 32.75 at STARBUCKS on 2027-01-01 using card **4321. Available balance SAR 1,200.00");
  assert.equal(r.direction, "out");
  assert.equal(r.amount, 32.75);
  assert.equal(r.party, "STARBUCKS");
});

test("حوالة صادرة مصروف والمستفيد", () => {
  const r = parseBankSms("حوالة صادرة\nالمستفيد: محمد سعيد\nمبلغ: 300 ريال");
  assert.equal(r.direction, "out");
  assert.equal(r.party, "محمد سعيد");
  assert.equal(r.amount, 300);
});
