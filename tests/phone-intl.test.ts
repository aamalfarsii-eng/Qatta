import test from "node:test";
import assert from "node:assert/strict";
import {isValidPhone,normalizePhone,phoneProblem} from "../src/lib/phone.ts";
test("gulf numbers keep normalizing as before",()=>{
 assert.equal(normalizePhone("0501234567","966"),"+966501234567");
 assert.equal(normalizePhone("٠٥٠١٢٣٤٥٦٧","966"),"+966501234567");
 assert.equal(normalizePhone("91234567","968"),"+96891234567");
 assert.equal(normalizePhone("33123456","974"),"+97433123456");
 assert.equal(normalizePhone("99123456","965"),"+96599123456");
 assert.equal(normalizePhone("501234567","971"),"+971501234567");
 assert.equal(normalizePhone("01001234567","20"),"+201001234567");
});
test("new countries validate by length",()=>{
 assert.equal(normalizePhone("07701234567","964"),"+9647701234567");
 assert.ok(isValidPhone("+9647701234567"));
 assert.ok(isValidPhone("+905321234567"));
 assert.ok(isValidPhone("+212612345678"));
 assert.ok(isValidPhone("+4915123456789"));
 assert.equal(isValidPhone("+90532123"),false);
 assert.match(phoneProblem("0532123","90")!,/تركيا/);
 assert.equal(normalizePhone("+90 532 123 45 67","966"),"+905321234567");
});
