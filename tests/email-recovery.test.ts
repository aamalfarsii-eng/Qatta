import { test } from "node:test";
import assert from "node:assert/strict";
import { looksLikeEmail, recoveryMessage } from "../src/lib/emailRecovery.ts";
import { codeMail, keyShape, mailConfig, replyMail } from "../src/lib/mail.ts";

test("الإرسال معطل دون مفتاح Resend، والمفتاح يُستخرج مما لُصق معه", () => {
  for (const v of [undefined, "", "  ", "qatta"]) assert.equal(mailConfig({ RESEND_API_KEY: v }), null);
  for (const v of ["re_abcd1234_XYZ", ' "re_abcd1234_XYZ"\n', "RESEND_API_KEY=re_abcd1234_XYZ"])
    assert.deepEqual(mailConfig({ RESEND_API_KEY: v }), { key: "re_abcd1234_XYZ", from: "hello@allinlingo.com" });
  const key = "re_abcd1234_" + "x".repeat(24);
  assert.equal(mailConfig({ RESEND_API_KEY: key + "z" })?.key, key);
  assert.ok(!keyShape("re_abcd1234_XYZ").includes("abcd"));
});

test("الرسالة بالعربية والإنجليزية وفيها الرمز", () => {
  for (const p of ["add", "reset"] as const) {
    const m = codeMail("012345", p);
    assert.match(m.subject, /012345/);
    assert.equal(m.text.split("012345").length, 3);
    assert.match(m.html, /dir="rtl"[\s\S]*dir="ltr"/);
  }
});

test("فحص البريد ورسائل القاعدة", () => {
  assert.ok(looksLikeEmail(" User.Name+x@Mail.example.com "));
  for (const bad of ["", "a@b", "a b@c.co", "a@b.co\nBcc: x@y.co", "a@@b.co", "a@b.co,c@d.co"]) assert.ok(!looksLikeEmail(bad), bad);
  assert.equal(recoveryMessage("ok"), null);
  for (const s of ["bad_email", "bad_pin", "no_pin", "rate", "bad_code", "unavailable", null]) assert.ok(recoveryMessage(s));
});

test("رسالة الرد: فيها الرد والملاحظة ورابطها، والنص المكتوب لا يصير HTML", () => {
  const m = replyMail("أبغى <b>تنبيه</b>", 'تم "التنفيذ" <img src=x>', "https://x.test");
  assert.match(m.text, /تم "التنفيذ"[\s\S]*أبغى <b>[\s\S]*https:\/\/x\.test\/\?open=feedback/);
  assert.ok(!/<b>|<img/.test(m.html));
  assert.ok(replyMail("أ".repeat(2000), "تم", "https://x.test").text.length < 800);
});
