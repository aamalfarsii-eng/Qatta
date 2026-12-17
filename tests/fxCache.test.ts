import { test } from "node:test";
import assert from "node:assert/strict";
import { cachedRate, parseFxCache, rememberRate } from "../src/lib/fxCache.ts";

test("fx cache stores, inverts and trims", () => {
  assert.deepEqual(parseFxCache("{bad"), {});
  let c = parseFxCache(JSON.stringify({ USDSAR: { rate: 3.75, date: "2026-12-16", at: 1 }, bad: { rate: 2 }, EURSAR: { rate: -1 } }));
  assert.deepEqual(Object.keys(c), ["USDSAR"]);
  assert.equal(cachedRate(c, "USD", "SAR")?.rate, 3.75);
  assert.equal(cachedRate(c, "SAR", "USD")?.rate, 0.26666667);
  assert.equal(cachedRate(c, "EUR", "SAR"), null);
  for (let i = 0; i < 45; i++) c = rememberRate(c, "A" + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26)) + "SAR", 1 + i, "d", 100 + i);
  assert.equal(Object.keys(c).length, 40);
  assert.equal(rememberRate(c, "x", 1, "d"), c);
});
