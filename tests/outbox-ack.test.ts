import test from "node:test";
import assert from "node:assert/strict";
import type { EventBundle } from "../src/types/budget.ts";
import { acknowledgeOutbox, enqueue, parseOutbox } from "../src/lib/outbox.ts";
const make = (id:string, name:string) => ({event:{id,name}} as unknown as EventBundle);
const sent = enqueue({},make("a","one"),null,"t");
test("ack removes only the matching persisted snapshot", () => {
  const current = enqueue(parseOutbox(JSON.stringify(sent)),make("b","other"),null);
  assert.deepEqual(Object.keys(acknowledgeOutbox(current,"a",sent.a)),["b"]);
});
test("same timestamp newer edit survives a late acknowledgement", () => {
  const next = enqueue(sent,make("a","two"),null,"t");
  assert.equal(acknowledgeOutbox(next,"a",sent.a),next);
  assert.equal(acknowledgeOutbox(next,"a",undefined),next);
  assert.deepEqual(acknowledgeOutbox({},"a",sent.a),{});
});
