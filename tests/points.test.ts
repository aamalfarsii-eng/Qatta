import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { creationKind, parseShort, pointsText, shortText, POINT_NAMES } from "../src/lib/points.ts";
import { holdPoints } from "../src/lib/pointsHold.ts";

test("كل مسار يدفع لنموذج يحجز النقاط قبله ثم يثبّتها أو يرجعها", () => {
  for (const r of readdirSync("src/app/api")) {
    let src = "";
    try { src = readFileSync(`src/app/api/${r}/route.ts`, "utf8"); } catch { continue; }
    if (!/new Anthropic\(/.test(src)) continue;
    assert.match(src, /holdPoints\(/, r);
    assert.match(src, /finally ?\{\s*await hold\.settle\(ok\)|hold\.settle\(false\)[\s\S]*/, r);
  }
});

test("أسعار القاعدة تغطي كل ما تعرضه الواجهة", () => {
  const sql = readFileSync("supabase/migrations/202612310005_points.sql", "utf8");
  for (const k of Object.keys(POINT_NAMES).filter((k) => k !== "welcome" && k !== "topup")) assert.ok(sql.includes(`('${k}', `), k);
});

test("النص: صيغة العدد، والرصيد الناقص", () => {
  assert.deepEqual([1, 2, 3, 10, 11, 100, 103, 1000].map((n) => pointsText(n, "ar")), ["نقطة وحدة", "نقطتين", "3 نقاط", "10 نقاط", "11 نقطة", "100 نقطة", "103 نقاط", "1,000 نقطة"]);
  assert.equal(shortText(20, 8, "ar"), "تحتاج 20 نقطة وعندك 8 نقاط.");
  assert.equal(shortText(20, 0, "en"), "You need 20 points and your balance is empty.");
  assert.deepEqual(parseShort("تعذّر: points_short:20:8"), { need: 20, have: 8 });
  assert.equal(parseShort("other"), null);
  assert.deepEqual(["trip", "project", "monthly"].map(creationKind), ["event", "project", "monthly"]);
});

test("الحجز: المفتاح يبقى في الخادم، والناقص يوقف، وتعذّر القاعدة يوقف، وقبل الترحيل مجاني", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
  let reply = () => Response.json({ on: true, id: "h1", cost: 20 });
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  t.mock.method(globalThis, "fetch", async (u: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(u), body: JSON.parse(String(init?.body)) });
    return String(u).includes("points_settle") ? new Response(null, { status: 204 }) : reply();
  });
  const h = await holdPoints("tok", "travel");
  assert.ok(h.ok);
  await h.settle(false);
  await h.settle(true); // الثانية لا أثر لها
  assert.equal(sent.length, 2);
  assert.deepEqual([sent[1].body.p_id, sent[1].body.p_ok], ["h1", false]);
  assert.equal(createHash("sha256").update(String(sent[1].body.p_key)).digest("hex"), sent[0].body.p_hash);

  reply = () => Response.json({ on: false });
  const off = await holdPoints("tok", "travel");
  assert.ok(off.ok);
  await off.settle(true);
  assert.equal(sent.length, 3);

  reply = () => Response.json({ code: "P0001", message: "points_short:20:8" }, { status: 400 });
  assert.deepEqual(await holdPoints("tok", "travel"), { ok: false, status: 402, error: "تحتاج 20 نقطة وعندك 8 نقاط." });
  reply = () => Response.json({ code: "XX000", message: "x" }, { status: 400 });
  assert.equal((await holdPoints("tok", "travel")).ok, false);
  reply = () => Response.json({ code: "PGRST202", message: "x" }, { status: 404 });
  assert.equal((await holdPoints("tok", "travel")).ok, true);
});
