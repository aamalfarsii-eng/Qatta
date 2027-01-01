import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBill } from "../src/lib/billParse.ts";

test("الإجمالي في السطر اللي بعده مع رمز العملة", () => {
  assert.equal(parseBill("Invoice\nTotal\n$11.90\nAmount due\n$11.90 USD", "x.pdf").amount, 11.9);
  assert.equal(parseBill("فاتورة ضريبية\nالإجمالي\n0.90 ر.س", "x.pdf").amount, 0.9);
});
