import test from "node:test";
import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import * as webpush from "web-push";
import { pushMessage, vapidKeyBytes } from "../src/lib/push.ts";

test("نص الإشعار: العربي كما هو، والإنجليزي بعنوان عام، والرابط يفتح الحدث", () => {
  const job = { title: "أحمد في رحلة أبها", body: "وصلت الفاتورة", kind: "message", event_id: "e1" };
  assert.deepEqual(pushMessage(job, "ar"), { title: "أحمد في رحلة أبها", body: "وصلت الفاتورة", url: "/?event=e1", tag: "e1" });
  const en = pushMessage(job, "en");
  assert.equal(en.title, "New message"); assert.equal(en.body, "أحمد في رحلة أبها · وصلت الفاتورة");
  assert.equal(pushMessage({ ...job, event_id: null, body: "x".repeat(400) }, "ar").body.length, 240);
  assert.equal(pushMessage({ ...job, event_id: null }, "ar").url, "/");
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
