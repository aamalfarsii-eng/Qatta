import { test } from "node:test";
import assert from "node:assert/strict";
import { guessLine } from "../src/lib/spendGuess.ts";

const lines = [{ title: "المقاضي" }, { title: "البنزين" }, { title: "المطاعم والقهوة" }, { title: "الإيجار" }];

test("guessLine يوجّه الصرف لقسمه من الوصف", () => {
  assert.equal(guessLine("بنده", lines)?.title, "المقاضي");
  assert.equal(guessLine("مقاضي الأسبوع", lines)?.title, "المقاضي");
  assert.equal(guessLine("محطة ساسكو", lines)?.title, "البنزين");
  assert.equal(guessLine("قهوة", lines)?.title, "المطاعم والقهوة");
  assert.equal(guessLine("عشاء", lines)?.title, "المطاعم والقهوة");
  assert.equal(guessLine("الايجار", lines)?.title, "الإيجار");
  assert.equal(guessLine("هدية", lines), null);
  assert.equal(guessLine("", lines), null);
});
