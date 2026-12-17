import { test } from "node:test";
import assert from "node:assert/strict";
import { evalAmountExpr, isAmountExpr, readAmount } from "../src/lib/amountExpr.ts";

test("حساب العمليات الأساسية بالأولوية", () => {
  assert.equal(evalAmountExpr("120+35*2"), 190);
  assert.equal(evalAmountExpr("(120+30)/3"), 50);
  assert.equal(evalAmountExpr("100-15.5"), 84.5);
  assert.equal(evalAmountExpr("10/3"), 3.33);
});
test("الأرقام العربية ورموز × ÷", () => {
  assert.equal(evalAmountExpr("٣٠٠÷٤"), 75);
  assert.equal(evalAmountExpr("٢٥ × ٤"), 100);
  assert.equal(evalAmountExpr("١٢٫٥+٢٫٥"), 15);
});
test("الرفض الآمن", () => {
  assert.equal(evalAmountExpr("5/0"), null);
  assert.equal(evalAmountExpr("2+"), null);
  assert.equal(evalAmountExpr("alert(1)"), null);
  assert.equal(evalAmountExpr("(2+3"), null);
});
test("التمييز بين الرقم والعملية", () => {
  assert.equal(isAmountExpr("1500"), false);
  assert.equal(isAmountExpr("-50"), false);
  assert.equal(isAmountExpr("50+5"), true);
  assert.equal(readAmount("12,500.5"), 12500.5);
  assert.equal(readAmount("200×3"), 600);
});
