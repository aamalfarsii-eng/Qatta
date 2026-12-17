import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAlertPrefs } from "../src/lib/alertPrefs.ts";

test("إعدادات التنبيهات: الافتراضي الكل مفعّل، وتُقرأ المحفوظة، والتالف يرجع للافتراضي", () => {
  assert.deepEqual(parseAlertPrefs(null), { overdue: true, due: true, over: true, warranty: true });
  assert.equal(parseAlertPrefs('{"over":false}').over, false);
  assert.equal(parseAlertPrefs('{"over":false}').due, true);
  assert.equal(parseAlertPrefs("{bad").warranty, true);
  assert.equal(parseAlertPrefs('{"due":"no"}').due, true);
});
