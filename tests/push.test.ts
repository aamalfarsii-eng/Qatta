import test from "node:test";
import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import * as webpush from "web-push";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { PUSH_RETURN_KEY, PUSH_USER_KEY, pushEndpointOk, pushMessage, pushTarget, pushTrail, stepLine, syncPush, testPush, vapidKeyBytes } from "../src/lib/push.ts";

test("نص الإشعار: العربي كما هو، والإنجليزي بعنوان عام، والرابط يفتح الحدث", () => {
  const job = { title: "أحمد في رحلة أبها", body: "وصلت الفاتورة", kind: "message", event_id: "e1" };
  assert.deepEqual(pushMessage(job, "ar"), { title: "أحمد في رحلة أبها", body: "وصلت الفاتورة", url: "/?event=e1&talk=chat", tag: "e1" });
  const en = pushMessage(job, "en");
  assert.equal(en.title, "New message"); assert.equal(en.body, "أحمد في رحلة أبها · وصلت الفاتورة");
  assert.equal(pushMessage({ ...job, event_id: null, body: "x".repeat(400) }, "ar").body.length, 240);
  assert.equal(pushMessage({ ...job, event_id: null }, "ar").url, "/");
  assert.equal(pushMessage({ ...job, kind: "feedback_status", event_id: null }, "ar").url, "/?open=feedback");
});

test("مفتاح VAPID العام يتحول لبايتات، والطلب المشفّر يُبنى بمفاتيح حقيقية", () => {
  const keys = webpush.generateVAPIDKeys();
  const bytes = vapidKeyBytes(keys.publicKey);
  assert.equal(bytes.length, 65); assert.equal(bytes[0], 4);
  const ecdh = createECDH("prime256v1"); ecdh.generateKeys();
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") } };
  const msg = pushMessage({ title: "t", body: "b", kind: "message", event_id: null }, "ar");
  const req = webpush.generateRequestDetails(sub, JSON.stringify(msg), { vapidDetails: { subject: "mailto:a@b.co", publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 60 });
  assert.equal(req.method, "POST"); assert.match(String(req.headers.Authorization), /^vapid t=/);
  assert.equal(req.headers["Content-Encoding"], "aes128gcm"); assert.ok((req.body as Buffer).length > 50);
});

test("رابط الإشعار يفتح المحادثة أو الاقتراحات، ولا نرسل إلا لخوادم الإشعارات المعروفة", () => {
  assert.deepEqual(pushTarget(pushMessage({ title: "", body: "", kind: "suggestion", event_id: "e1" }, "ar").url), { event: "e1", talk: "ideas" });
  assert.deepEqual(pushTarget("https://q.test/?event=e1&talk=evil"), { event: "e1" });
  assert.equal(pushTarget("/"), null);
  assert.ok(pushEndpointOk("https://fcm.googleapis.com/fcm/send/a")); assert.ok(pushEndpointOk("https://web.push.apple.com/a"));
  assert.ok(pushEndpointOk("https://updates.push.services.mozilla.com/wpush/v2/a")); assert.ok(pushEndpointOk("https://wns2-am3p.notify.windows.com/w/?token=a"));
  for (const bad of ["http://fcm.googleapis.com/a", "https://169.254.169.254/a", "https://fcm.googleapis.com.evil.test/a", "https://localhost/a", "https://fcm.googleapis.com:8443/a", "x"]) assert.ok(!pushEndpointOk(bad), bad);
});

function device(opts: { owner?: string; back?: string; endpoint?: string; key?: string; saveCode?: (endpoint: string) => string | undefined }) {
  const keys = webpush.generateVAPIDKeys();
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = keys.publicKey;
  let n = 0;
  const saved: string[] = [], dropped: string[] = [], disk = new Map<string, string>(opts.owner ? [[PUSH_USER_KEY, opts.owner]] : []);
  const make = (endpoint: string, key: string) => ({ endpoint, options: { applicationServerKey: vapidKeyBytes(key).buffer }, toJSON: () => ({ keys: { p256dh: "p", auth: "a" } }), unsubscribe: async () => { dropped.push(endpoint); sub = null; return true; } });
  if (opts.back) disk.set(PUSH_RETURN_KEY, opts.back);
  let sub: ReturnType<typeof make> | null = opts.endpoint ? make(opts.endpoint, opts.key ?? keys.publicKey) : null;
  const reg = { pushManager: { getSubscription: async () => sub, subscribe: async () => (sub = make("new" + ++n, keys.publicKey)) } };
  const store = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) };
  const def = (k: string, value: unknown) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  def("Notification", { permission: "granted" }); def("localStorage", store); def("navigator", { serviceWorker: { getRegistration: async () => reg } });
  def("window", { PushManager: 1, Notification: 1 });
  const db = { from: () => ({ upsert: async (r: { endpoint: string }) => { const code = opts.saveCode?.(r.endpoint); if (!code) saved.push(r.endpoint); return { error: code ? { code } : null }; } }) };
  return { run: (user: string) => syncPush(db as never, user, "ar").finally(() => { for (const k of ["window", "Notification", "localStorage"]) delete (globalThis as Record<string, unknown>)[k]; }), saved, dropped, owner: () => disk.get(PUSH_USER_KEY) };
}

test("عند الفتح: اشتراك سقط أو تغيّر مفتاحه يتجدد ويُحفظ، ومن لم يفعّل لا يُشترك", async () => {
  let d = device({ owner: "u1" }); await d.run("u1"); assert.deepEqual(d.saved, ["new1"]);
  d = device({ owner: "u1", endpoint: "old" }); await d.run("u1"); assert.deepEqual([d.saved, d.dropped], [["old"], []]);
  d = device({ owner: "u1", endpoint: "old", key: webpush.generateVAPIDKeys().publicKey }); await d.run("u1"); assert.deepEqual([d.saved, d.dropped], [["new1"], ["old"]]);
  d = device({}); await d.run("u1"); assert.deepEqual([d.saved, d.owner()], [[], undefined]);
});

test("من خرج والإشعارات مفعّلة ترجع له وحدها عند دخوله، ولا تتفعّل لحساب غيره", async () => {
  let d = device({ back: "u1" }); await d.run("u1"); assert.deepEqual([d.saved, d.owner()], [["new1"], "u1"]);
  d = device({ back: "u1" }); await d.run("u2"); assert.deepEqual([d.saved, d.owner()], [[], undefined]);
});

test("اشتراك بقي من حساب سابق على الجهاز يُلغى ولا يُنقل للحساب الجديد", async () => {
  let d = device({ owner: "u1", endpoint: "old" }); await d.run("u2"); assert.deepEqual([d.saved, d.dropped, d.owner()], [[], ["old"], undefined]);
  d = device({ endpoint: "old", saveCode: () => "42501" }); await d.run("u2"); assert.deepEqual([d.saved, d.dropped], [[], ["old"]]);
  d = device({ endpoint: "old" }); await d.run("u1"); assert.deepEqual([d.saved, d.owner()], [["old"], "u1"]);
  d = device({ endpoint: "old", saveCode: () => "500" }); await d.run("u1"); assert.deepEqual([d.dropped, d.owner()], [[], undefined]);
});

function worker(pages: { url: string; replies?: boolean }[], ua = "Chrome AppleWebKit", blocked = false, listed = 1) {
  const log: string[] = [], on: Record<string, (e: unknown) => void> = {};
  const list = pages.map((p) => ({ url: p.url, visibilityState: "visible", focused: true,
    focus() { log.push("focus"); return Promise.resolve(this); }, navigate: async (u: string) => { log.push("navigate " + u); },
    postMessage: (m: { url: string; type: string; ok?: boolean }, ports: { postMessage: (x: string) => void }[]) => { if (m.type === "qatta-push-test") return void log.push("told " + m.ok); log.push("ask " + m.url); if (p.replies) ports[0].postMessage("ok"); } }));
  const self = { location: { origin: "https://q.test" }, navigator: { userAgent: ua }, addEventListener: (k: string, f: (e: unknown) => void) => { on[k] = f; },
    clients: { matchAll: async () => list, openWindow: async (u: string) => { log.push("open " + u); } }, registration: { showNotification: async (t: string) => { if (blocked) throw new Error("no permission"); log.push("show " + t); }, getNotifications: async () => Array(listed) } };
  class Channel { port1: { onmessage?: () => void } = {}; port2 = { postMessage: () => this.port1.onmessage?.() }; }
  runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), { self, URL, MessageChannel: Channel, setTimeout: (f: () => void) => setTimeout(f, 5), clearTimeout, caches: {} });
  return async (kind: string, extra: object) => { let p: unknown; on[kind]({ waitUntil: (x: unknown) => { p = x; }, ...extra }); await p; return log; };
}

test("الضغط على الإشعار: الصفحة المفتوحة تفتح الحدث بنفسها، والقديمة تُنقل، وصفحة المشاركة لا تُمس", async () => {
  const click = { notification: { close() {}, data: { url: "/?event=e1" } } }, u = "https://q.test/?event=e1";
  assert.deepEqual(await worker([{ url: "https://q.test/?event=x", replies: true }])("notificationclick", click), ["focus", "ask " + u]);
  assert.deepEqual(await worker([{ url: "https://q.test/" }])("notificationclick", click), ["focus", "ask " + u, "navigate " + u]);
  assert.deepEqual(await worker([{ url: "https://q.test/share/abc", replies: true }])("notificationclick", click), ["open " + u]);
});

test("عرض الإشعار: لا يظهر والتطبيق أمام المستخدم إلا التجريبي، وفي سفاري يظهر دائمًا", async () => {
  const push = (d: object) => ({ data: { json: () => d } }), open = [{ url: "https://q.test/" }];
  assert.deepEqual(await worker(open)("push", push({ title: "a" })), []);
  assert.deepEqual(await worker(open)("push", push({ title: "a", always: true })), ["show a", "told true"]);
  assert.deepEqual(await worker(open, undefined, true)("push", push({ title: "a", always: true })), ["told false"]);
  assert.deepEqual(await worker(open, undefined, false, 0)("push", push({ title: "a", always: true })), ["show a", "told false"], "قُبل ولم يظهر");
  assert.deepEqual(await worker(open, "iPhone AppleWebKit Safari")("push", push({ title: "a" })), ["show a"]);
  assert.deepEqual(await worker([])("push", push({ title: "a" })), ["show a"]);
});

test("الإشعار التجريبي: لا نقول «وصل» إلا بعد أن يؤكده الجهاز، وما لم يصل نجدد اشتراكه", async () => {
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = webpush.generateVAPIDKeys().publicKey;
  const real = globalThis.fetch;
  const run = async (status: number, reply?: boolean) => {
    const log: string[] = [], sw = new EventTarget();
    const make = (endpoint: string) => ({ endpoint, toJSON: () => ({}), unsubscribe: async () => { log.push("drop " + endpoint); sub = null; } });
    let sub: ReturnType<typeof make> | null = make("old");
    const reg = { update: async () => {}, pushManager: { getSubscription: async () => sub, subscribe: async () => (sub = make("new")) } };
    Object.defineProperty(globalThis, "navigator", { value: { serviceWorker: Object.assign(sw, { getRegistration: async () => reg }) }, configurable: true, writable: true });
    const db = { auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) }, from: () => ({ delete: () => ({ eq: async (_: string, e: string) => { log.push("forget " + e); } }), upsert: async (r: { endpoint: string }) => { log.push("save " + r.endpoint); return { error: null }; } }) };
    globalThis.fetch = (async () => { if (reply !== undefined) sw.dispatchEvent(new MessageEvent("message", { data: { type: "qatta-push-test", ok: reply } })); return new Response("{}", { status }); }) as typeof fetch;
    try { return [await testPush(db as never, {}, "ar", 20).catch(() => "error"), log]; } finally { globalThis.fetch = real; }
  };
  assert.deepEqual(await run(200, true), ["shown", []]);
  assert.deepEqual(await run(200, false), ["blocked", []]);
  assert.deepEqual(await run(200), ["lost", ["forget old", "drop old", "save new"]]);
  assert.deepEqual(await run(410), ["gone", []]);
  assert.deepEqual(await run(429), ["wait", []]);
  assert.deepEqual(await run(502), ["error", []]);
});

test("سجل التجربة: آخر خمس خطوات قصيرة، ولا يُحفظ من المتصفح نص حر", () => {
  const at = new Date("2026-12-27T01:02:03.456Z");
  assert.deepEqual(pushTrail(undefined, "sent:201", at), ["2026-12-27T01:02:03 sent:201"]);
  assert.deepEqual(pushTrail("x", "a", at), ["2026-12-27T01:02:03 a"]);
  let t: string[] = []; for (let i = 0; i < 9; i++) t = pushTrail(t, "s" + i, at);
  assert.deepEqual(t.map((x) => x.slice(20)), ["s4", "s5", "s6", "s7", "s8"]);
  const line = stepLine("push:no", { permission: "granted", installed: true, standalone: false, browser: "Chrome/159", os: "Android/16.0.0", build: "abc", phone: "0500000000" });
  assert.equal(line, "push:no perm=granted app=true standalone=false Chrome/159 Android/16.0.0 v=abc");
  assert.ok(stepLine("<b>".repeat(99), { browser: "x y\n".repeat(999) }).length < 200);
  assert.ok(stepLine("push:no", null).startsWith("push:no perm= "));
});

test("تنبيه من سجّل برقم أضفته يفتح المشاركين", async () => {
  const { notificationFocus } = await import("../src/lib/talkCore.ts");
  assert.deepEqual(notificationFocus({ kind: "join", itemId: null, createdAt: "" }), { view: "people" });
  assert.deepEqual(pushTarget(pushMessage({ title: "", body: "", kind: "join", event_id: "e1" }, "ar").url), { event: "e1", talk: "people" });
});
