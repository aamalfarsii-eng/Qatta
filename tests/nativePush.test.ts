import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { fcmEndpoint, fcmToken, isFcmEndpoint } from "../src/lib/nativePush.ts";
import { serviceAccount } from "../src/lib/fcmServer.ts";
import { pushEndpointOk } from "../src/lib/push.ts";

const TOKEN = "dGVzdC10b2tlbg:APA91bH-abc_DEF.123456789";

test("رمز Firebase يرجع كما هو ويمر من فحص عنوان الاشتراك", () => {
  const e = fcmEndpoint(TOKEN);
  assert.ok(isFcmEndpoint(e));
  assert.equal(fcmToken(e), TOKEN);
  assert.ok(pushEndpointOk(e));
  assert.ok(e.length <= 1000);
});

test("عناوين المتصفح العادية ما تُعامل كأجهزة تطبيق", () => {
  assert.equal(fcmToken("https://fcm.googleapis.com/fcm/send/abc"), null);
  assert.equal(fcmToken(fcmEndpoint("short")), null);
  assert.equal(fcmToken(fcmEndpoint("bad token with spaces and more")), null);
});

test("حساب الخدمة يُقرأ من JSON أو base64 ويرفض الناقص", () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 1024 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const json = JSON.stringify({ project_id: "hisba", client_email: "x@hisba.iam.gserviceaccount.com", private_key: pem.replace(/\n/g, "\\n") });
  const a = serviceAccount(json);
  assert.equal(a?.project_id, "hisba");
  assert.ok(a?.private_key.includes("\n-----END"));
  assert.equal(serviceAccount(Buffer.from(json).toString("base64"))?.client_email, "x@hisba.iam.gserviceaccount.com");
  assert.equal(serviceAccount(""), null);
  assert.equal(serviceAccount('{"project_id":"x"}'), null);
});
