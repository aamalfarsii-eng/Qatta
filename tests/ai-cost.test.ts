import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { costMeter, messageUsd } from "../src/lib/aiCost.ts";

const near = (a: number | null, b: number) => assert.ok(a != null && Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test("تكلفة الرد من سعر النموذج، والبحث، والملف الطويل", () => {
  near(messageUsd({ model: "claude-haiku-5-5", usage: { input_tokens: 4000, output_tokens: 1000 } }), 0.0009);
  near(messageUsd({ model: "claude-haiku-5-5", usage: { input_tokens: 200_000, output_tokens: 1000 } }), 0.1025);
  near(messageUsd({ model: "claude-sonnet-5-5", usage: { input_tokens: 50_000, output_tokens: 8000, server_tool_use: { web_search_requests: 4 } } }), 0.22);
  assert.equal(messageUsd({ model: "unknown", usage: { input_tokens: 1, output_tokens: 1 } }), null);
});

test("الجولات والنموذج البديل: كل جولة بسعرها", () => {
  near(messageUsd({ model: "claude-opus-5-5", usage: { input_tokens: 1000, output_tokens: 100, iterations: [
    { model: "claude-haiku-5-5", input_tokens: 1000, output_tokens: 0 },
    { model: null, input_tokens: 1000, output_tokens: 100 },
  ] } }), 0.0001 + 0.006);
});

test("يسجل سطرًا واحدًا لكل استخدام، ولا يرمي خطأ إذا تعذر التسجيل", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  const sent: Record<string, unknown>[] = [];
  let down = false;
  t.mock.method(globalThis, "fetch", async (_u: unknown, init?: RequestInit) => {
    if (down) throw new TypeError("offline");
    sent.push(JSON.parse(String(init?.body)));
    return new Response(null, { status: 204 });
  });
  t.mock.method(console, "error", () => {});
  await costMeter("tok", "travel").save(false);
  assert.equal(sent.length, 0);
  const m = costMeter("tok", "travel");
  m.add({ model: "claude-sonnet-5-5", usage: { input_tokens: 1000, output_tokens: 0, server_tool_use: { web_search_requests: 2 } } });
  m.add({ model: "claude-sonnet-5-5", usage: { input_tokens: 1000, output_tokens: 1000 } });
  await m.save(true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].p_searches, 2);
  assert.equal(sent[0].p_input, 2000);
  near(sent[0].p_usd as number, 0.034);
  down = true;
  await m.save(true);
});

test("كل مسار يستدعي النموذج يقيس تكلفته", () => {
  for (const r of readdirSync("src/app/api")) {
    let src = "";
    try { src = readFileSync(`src/app/api/${r}/route.ts`, "utf8"); } catch { continue; }
    if (/new Anthropic\(/.test(src)) assert.match(src, /costMeter\(/, r);
  }
});
