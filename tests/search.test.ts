import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesSearch, searchNorm } from "../src/lib/search.ts";

test("searchNorm يوحّد الأرقام والهمزات والتاء والتشكيل والمسافات", () => {
  assert.equal(searchNorm("  فاتورةُ  ٠٠١ "), "فاتوره 001");
  assert.equal(searchNorm("إيجار"), searchNorm("ايجار"));
  assert.equal(searchNorm("مستشفى"), searchNorm("مستشفي"));
});

test("matchesSearch: أرقام عربية، كلمات ناقصة، عدة كلمات، مبالغ وتواريخ", () => {
  const inv = ["متجر المنزل", "001", "غلاية", "أكواب", 140, "2027-01-01"];
  assert.ok(matchesSearch(inv, "٠٠١"));
  assert.ok(matchesSearch(inv, "001"));
  assert.ok(matchesSearch(inv, "غلا"));
  assert.ok(matchesSearch(inv, "المنزل  غلاية"));
  assert.ok(matchesSearch(inv, "اكواب"));
  assert.ok(matchesSearch(inv, "140.00"));
  assert.ok(matchesSearch(inv, "١٤٠"));
  assert.ok(matchesSearch(inv, "1/1/2027"));
  assert.ok(matchesSearch(["1,200 ريال"], "1200"));
  assert.ok(!matchesSearch(inv, "فاكهة"));
  assert.ok(matchesSearch(inv, ""));
});
