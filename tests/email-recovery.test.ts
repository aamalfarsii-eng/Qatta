import { test } from "node:test";
import assert from "node:assert/strict";
import { looksLikeEmail, recoveryMessage } from "../src/lib/emailRecovery.ts";
import { codeMail, mailConfig } from "../src/lib/mail.ts";

test("الإرسال معطل حتى يُضبط مفتاح Resend أو خادم SMTP كامل", () => {
  assert.equal(mailConfig({}), null);
  assert.equal(mailConfig({ RESEND_API_KEY: "  " }), null);
  assert.equal(mailConfig({ MAIL_USER: "a", MAIL_PASS: "b" }), null);
  const c = mailConfig({ RESEND_API_KEY: ' "re_key"\n' })!;
  assert.deepEqual([c.host, c.port, c.secure, c.user, c.pass, c.from], ["smtp.resend.com", 465, true, "resend", "re_key", "hello@allinlingo.com"]);
  assert.equal(mailConfig({ MAIL_USER: "a", MAIL_PASS: "b", MAIL_HOST: "smtp.x.co" })!.secure, false);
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
