import { test } from "node:test";
import assert from "node:assert/strict";
import { recoveryRoute } from "../src/lib/recovery.ts";

test("recovery only prefills valid Saudi mobiles", () => {
  assert.equal(recoveryRoute("٠٥٥١٢٣٤٥٦٧","966",true,false).phone, "+966551234567");
  assert.equal(recoveryRoute("+966551234567","44",true,false).kind, "sms");
  assert.equal(recoveryRoute("05","966",true,false).phone, "");
  assert.equal(recoveryRoute("","966",true,false).kind, "sms");
});
test("no SMS fallback for international, local or disabled service", () => {
  assert.equal(recoveryRoute("+447700900123","966",true,false).kind, "international");
  assert.equal(recoveryRoute("","44",true,false).kind, "international");
  assert.equal(recoveryRoute("","966",true,true).kind, "local");
  assert.equal(recoveryRoute("","966",false,false).kind, "unavailable");
});
