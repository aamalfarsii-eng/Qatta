import test from "node:test";
import assert from "node:assert/strict";
import { inviteText, smsTo, toPickedContacts, whatsappTo } from "../src/lib/contacts.ts";

test("contacts: first valid phone, dedupe, skip empty", () => {
  const r = toPickedContacts([
    { name: ["خالد"], tel: ["123", "050 123 4567"] },
    { name: ["خالد 2"], tel: ["+966501234567"] },
    { name: [""], tel: [] },
    { name: ["سارة"], tel: [] },
  ]);
  assert.deepEqual(r, [
    { name: "خالد", phoneNormalized: "+966501234567" },
    { name: "سارة", phoneNormalized: null },
  ]);
});

test("invite links", () => {
  const t = inviteText({ name: "خالد", eventName: "رحلة", url: "https://x.y" });
  assert.match(t, /هلا خالد/);
  assert.ok(whatsappTo("+966501234567", t).startsWith("https://wa.me/966501234567?text="));
  assert.ok(smsTo("+966501234567", "a b").endsWith("?body=a%20b"));
  assert.ok(smsTo("+966501234567", "a", true).includes("&body="));
});

test("contacts: tolerates nulls and non-arrays from the browser", () => {
  const r = toPickedContacts([{ name: [null, " ريم "], tel: [null, "0551234567"] }, { name: "فهد", tel: "0561234567" }, null as never]);
  assert.deepEqual(r, [
    { name: "ريم", phoneNormalized: "+966551234567" },
    { name: "فهد", phoneNormalized: "+966561234567" },
  ]);
});
