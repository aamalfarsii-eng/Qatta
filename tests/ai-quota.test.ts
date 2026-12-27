import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { AI_LIMITS, aiGate, bearer } from "../src/lib/aiQuota.ts";

test("كل مسار يستدعي النموذج عليه حد يومي لكل حساب", () => {
  for (const r of readdirSync("src/app/api")) {
    let src = "";
    try { src = readFileSync(`src/app/api/${r}/route.ts`, "utf8"); } catch { continue; }
    if (!/new Anthropic\(|createWorker\(/.test(src)) continue;
    assert.match(src, /aiGate\(|bump_ai_usage/, r);
  }
  for (const n of Object.values(AI_LIMITS)) assert.ok(n >= 1 && n <= 100); // حدود bump_ai_usage
});

test("بلا دخول لا يُستدعى النموذج، والحد يوقفه، وتعذّر العدّاد يوقفه", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  let user = 200, left: unknown = 5, rpc = 200;
  const sent: string[] = [];
  t.mock.method(globalThis, "fetch", async (u: RequestInfo | URL, init?: RequestInit) => {
    const url = String(u instanceof Request ? u.url : u);
    if (url.includes("/auth/v1/user")) return Response.json(user === 200 ? { id: "u1", aud: "authenticated" } : { msg: "bad" }, { status: user });
    sent.push(String(init?.body));
    return Response.json(left, { status: rpc });
  });
  assert.equal(await aiGate("", "expense"), "signin");
  assert.equal(await aiGate("tok", "expense"), "ok");
  assert.deepEqual(JSON.parse(sent[0]), { p_kind: "expense", p_limit: AI_LIMITS.expense });
  left = -1;
  assert.equal(await aiGate("tok", "expense"), "limit");
  rpc = 500;
  assert.equal(await aiGate("tok", "expense"), "unavailable");
  user = 401;
  assert.equal(await aiGate("tok", "expense"), "signin");
  assert.equal(bearer(new Request("https://x.test", { headers: { authorization: "Bearer abc" } })), "abc");
  assert.equal(bearer(new Request("https://x.test")), "");
});
