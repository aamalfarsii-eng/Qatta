import test from "node:test";
import assert from "node:assert/strict";
import { parseVCards, pickProblem, toPhoneBook, inviteText, smsTo, toPickedContacts, whatsappTo } from "../src/lib/contacts.ts";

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

test("pickProblem explains an empty return and stays quiet on success", async () => {
  const { pickProblem, EMPTY_PICK } = await import("../src/lib/contacts.ts");
  assert.equal(pickProblem({ contacts: [], chosen: 0 }), EMPTY_PICK);
  assert.equal(pickProblem({ contacts: [{ name: "خالد", phoneNormalized: "+966501234567" }], chosen: 1 }), null);
  assert.match(pickProblem({ contacts: [], chosen: 0, error: "TypeError: x" }) ?? "", /TypeError/);
});

test("parsePastedPeople reads name and number on one line or two", async () => {
  const { parsePastedPeople } = await import("../src/lib/contacts.ts");
  const out = parsePastedPeople("خالد 0551234567\nسارة\n+966 50 123 4567\n0551234567\nكلام بدون رقم");
  assert.deepEqual(out, [
    { name: "خالد", phoneNormalized: "+966551234567" },
    { name: "سارة", phoneNormalized: "+966501234567" },
  ]);
  assert.deepEqual(parsePastedPeople("مرحبا"), []);
  assert.deepEqual(parsePastedPeople("بسام: ٠٥٥٩٨٧٦٥٤٣"), [{ name: "بسام", phoneNormalized: "+966559876543" }]);
});

test("empty early pick points to the Chrome bug", async () => {
  const { pickProblem, CHROME_BUG, EMPTY_PICK } = await import("../src/lib/contacts.ts");
  assert.equal(pickProblem({ contacts: [], chosen: 0, early: true }), CHROME_BUG);
  assert.equal(pickProblem({ contacts: [], chosen: 0 }), EMPTY_PICK);
});

test("buggy Chrome is only before 159 on Android 17+", async () => {
  const { isBuggyChrome, pickProblem, CHROME_OLD } = await import("../src/lib/contacts.ts");
  assert.equal(isBuggyChrome(158, 17), true);
  assert.equal(isBuggyChrome(159, 17), false);
  assert.equal(isBuggyChrome(158, 16), false);
  assert.equal(isBuggyChrome(null, 17), false);
  assert.equal(pickProblem({ contacts: [], chosen: 0, early: true, knownBug: true }), CHROME_OLD);
});

test("phone book from the Android app keeps contacts with numbers, sorted by name", () => {
  const book = toPhoneBook([
    { contactId: "2", name: { display: "سعد" }, phones: [{ number: "0551234567" }] },
    { contactId: "1", name: { display: "أحمد" }, phones: [{ number: null }, { number: "+966 50 111 2222" }] },
    { contactId: "3", name: { display: "بدون رقم" }, phones: [] },
    { contactId: "4", name: { given: "Ana", family: "Lee" }, phones: [{ number: "0509998888" }] },
  ]);
  assert.deepEqual(book.map((c) => c.name), ["أحمد", "سعد", "Ana Lee"]);
  assert.deepEqual(book[0].tels, ["+966 50 111 2222"]);
});

test("app picker: cancelling says nothing, a denied permission explains where to allow it", () => {
  assert.equal(pickProblem({ contacts: [], chosen: 0, native: true }), null);
  assert.match(pickProblem({ contacts: [], chosen: 0, error: "denied" }) ?? "", /إعدادات/);
});

test("ملف جهات الآيفون: الاسم والأرقام، والباقي يُهمل", () => {
  const vcf = [
    "BEGIN:VCARD", "VERSION:3.0", "N:العتيبي;خالد;;;", "FN:خالد العتيبي", "ORG:شركة\\, محدودة;",
    "TEL;type=CELL;type=VOICE;type=pref:050 123 4567", "item1.TEL:+971 50 111 2222", "item1.X-ABLabel:عمل",
    "PHOTO;ENCODING=b;TYPE=JPEG:/9j/4AAQ", " SkZJRgABAQ", "END:VCARD",
    "BEGIN:VCARD", "VERSION:3.0", "N:;سارة;;;", "TEL;type=CELL:0551234567", "END:VCARD",
    "BEGIN:VCARD", "VERSION:3.0", "FN:بدون رقم", "END:VCARD",
  ].join("\r\n");
  const book = parseVCards(vcf);
  assert.deepEqual(book.map((c) => [c.name, c.tels]), [["خالد العتيبي", ["050 123 4567", "+971 50 111 2222"]], ["سارة", ["0551234567"]]]);
  assert.equal(parseVCards("مو ملف جهات").length, 0);
});

test("لصق رسائل واتساب: اسم المرسل يكفي إذا ما كتب اسمه", async () => {
  const { parsePastedPeople } = await import("../src/lib/contacts.ts");
  const text = "\u200e[30/12/2026, 9:05:12 PM] خالد: 0551234567\n[30/12/2026, 9:06 PM] ~ Sara: سارة العلي \u202a+966 50 123 4567\u202c\n[30/12/2026, 9:07 PM] +966 54 444 5555: فهد\n0544445555\n[30/12/2026, 9:08 PM] ريم: تمام";
  assert.deepEqual(parsePastedPeople(text).map((p) => [p.name, p.phoneNormalized]), [["خالد", "+966551234567"], ["سارة العلي", "+966501234567"], ["فهد", "+966544445555"]]);
});

test("اقتراح جهات الآيفون في سفاري وحده", async () => {
  const { isIosSafari } = await import("../src/lib/contacts.ts");
  const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  assert.equal(isIosSafari(`${ios} Version/18.5 Mobile/15E148 Safari/604.1`), true);
  assert.equal(isIosSafari(`${ios} CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1`), false);
  assert.equal(isIosSafari(`${ios} FxiOS/145.0 Mobile/15E148 Safari/605.1.15`), false);
  assert.equal(isIosSafari(`${ios} Mobile/15E148`), false);
});
