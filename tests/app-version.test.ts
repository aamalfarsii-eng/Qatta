import test from "node:test";
import assert from "node:assert/strict";
import { AWAY_MS, newerBuild, updateNow } from "../src/lib/appVersion.ts";

test("النسخة الجديدة تُعرف من الخادم، والانقطاع أو الرد الغريب لا يحدّث الصفحة", async () => {
  const real = globalThis.fetch;
  const live = (body: unknown, status = 200) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as typeof fetch; };
  try {
    live({ build: "b2" }); assert.equal(await newerBuild("b1"), "b2"); assert.equal(await newerBuild("b2"), null); assert.equal(await newerBuild(""), null, "التطوير");
    live({ build: "" }); assert.equal(await newerBuild("b1"), null);
    live({}); assert.equal(await newerBuild("b1"), null);
    live({ build: "b2" }, 401); assert.equal(await newerBuild("b1"), null);
    globalThis.fetch = (async () => { throw new TypeError("offline"); }) as typeof fetch; assert.equal(await newerBuild("b1"), null);
  } finally { globalThis.fetch = real; }
});

test("الصفحة تتحدث وحدها بعد غياب طويل فقط، ولا شيء في يد صاحبها", () => {
  assert.equal(updateNow(AWAY_MS, false), true);
  assert.equal(updateNow(AWAY_MS, true), false, "نموذج أو نافذة مفتوحة");
  assert.equal(updateNow(20_000, false), false, "ذهب لقراءة رمز الدخول ورجع");
});
