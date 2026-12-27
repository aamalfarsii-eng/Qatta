import { test } from "node:test";
import assert from "node:assert/strict";

// متصفح بسيط: تاريخ وحدث popstate
function fakeBrowser() {
  const entries: unknown[] = [null];
  let at = 0;
  const listeners: (() => void)[] = [];
  const history = {
    get state() { return entries[at]; },
    pushState(s: unknown) { entries.splice(at + 1); entries.push(s); at++; },
    back() { if (at > 0) { at--; queueMicrotask(() => listeners.forEach((l) => l())); } },
  };
  (globalThis as Record<string, unknown>).history = history;
  (globalThis as Record<string, unknown>).window = { addEventListener: (_: string, l: () => void) => listeners.push(l) };
  return { history, depth: () => at };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

test("زر الرجوع يقفل آخر نافذة فقط، والقفل من الزر يشيل خطوتها", async () => {
  const b = fakeBrowser();
  const { pushBack, backDepth } = await import("../src/lib/backStack.ts");
  const closed: string[] = [];
  const releaseEvent = pushBack(() => closed.push("event"));
  await tick();
  const releaseReport = pushBack(() => closed.push("report"));
  await tick();
  assert.equal(backDepth(), 2);
  b.history.back(); // زر الجوال
  await tick();
  assert.deepEqual(closed, ["report"]);
  assert.equal(backDepth(), 1);
  releaseReport(); // انقفلت أصلًا: ما يرجع خطوة ثانية
  await tick();
  assert.equal(b.depth(), 1);
  releaseEvent(); // قفل من زر التطبيق
  await tick();
  assert.equal(b.depth(), 0);
  assert.deepEqual(closed, ["report"]);
  assert.equal(backDepth(), 0);
  // نافذة انقفلت قبل ما تتسجل ما تلمس التاريخ
  const quick = pushBack(() => closed.push("quick"));
  quick();
  await tick();
  assert.equal(b.depth(), 0);
  assert.equal(backDepth(), 0);
  // نافذتان فوق الحدث انقفلتا معًا، والسفلى أولًا: الحدث يبقى مفتوحًا
  const event = pushBack(() => closed.push("event"));
  await tick();
  const bills = pushBack(() => closed.push("bills"));
  await tick();
  const review = pushBack(() => closed.push("review"));
  await tick();
  bills();
  review();
  await tick();
  assert.deepEqual(closed, ["report"]);
  assert.equal(backDepth(), 1);
  assert.equal(b.depth(), 1);
  event();
  await tick();
  assert.equal(b.depth(), 0);
});
