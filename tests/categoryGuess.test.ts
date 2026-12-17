import { test } from "node:test";
import assert from "node:assert/strict";
import { guessCategory } from "../src/lib/categoryGuess.ts";

test("تصنيفات الرحلة من الاسم", () => {
  assert.equal(guessCategory("فندق"), "lodging");
  assert.equal(guessCategory("مطاعم"), "food");
  assert.equal(guessCategory("طيران"), "transport");
  assert.equal(guessCategory("تذاكر الملاهي"), "activities");
  assert.equal(guessCategory("بقالة"), "supplies");
  assert.equal(guessCategory("س"), null);
  assert.equal(guessCategory("شيء غريب"), null);
});
test("التصنيفات الخاصة بالاسم", () => {
  const cats: { key: `custom-${string}`; name: string }[] = [{ key: "custom-1", name: "الكهرباء والماء" }, { key: "custom-2", name: "السباكة" }];
  assert.equal(guessCategory("فاتورة الكهرباء", cats), "custom-1");
  assert.equal(guessCategory("سباكة الحمام", cats), "custom-2");
  assert.equal(guessCategory("فندق", cats), null);
});
