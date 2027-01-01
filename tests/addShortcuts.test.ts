import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanShortcuts, orderDestinations } from "../src/lib/addShortcuts.ts";

test("الاختصارات أربعة بلا تكرار وتكمل من الافتراضي", () => {
  assert.deepEqual(cleanShortcuts(["house", "house", "x", "split"]), ["house", "split", "spend", "bill"]);
  assert.deepEqual(cleanShortcuts(null), ["spend", "bill", "event", "project"]);
});
test("عناصر الصفحة الحالية أول ثم الباقي", () => {
  const e = (id: string, u: string) => ({ id, updatedAt: u });
  const all = [e("p1", "1"), e("t1", "3"), e("t2", "2"), e("p2", "4")];
  assert.deepEqual(orderDestinations(all, [all[1], all[2]]).map((x) => x.id), ["t1", "t2", "p2", "p1"]);
});
