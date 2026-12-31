import test from "node:test";
import assert from "node:assert/strict";
import { allowShake, asksForShake, onIos } from "../src/lib/shake.ts";

const withSensor = async (sensor: unknown, run: () => Promise<void>) => {
  const g = globalThis as { window?: unknown };
  const was = g.window;
  g.window = { DeviceMotionEvent: sensor };
  try {
    await run();
  } finally {
    g.window = was;
  }
};

test("shake needs permission on iPhone and stays off when refused", async () => {
  await withSensor({ requestPermission: async () => "granted" }, async () => {
    assert.equal(asksForShake(), true);
    assert.equal(await allowShake(), true);
  });
  await withSensor({ requestPermission: async () => "denied" }, async () => assert.equal(await allowShake(), false));
  await withSensor({ requestPermission: async () => { throw new Error("NotAllowedError"); } }, async () => assert.equal(await allowShake(), false));
});

test("shake works without a question where the browser has no gate, and is off with no sensor", async () => {
  await withSensor({}, async () => assert.equal(await allowShake(), true));
  await withSensor(undefined, async () => assert.equal(await allowShake(), false));
});

test("iPhone and iPad are recognised, including iPad posing as a Mac", () => {
  assert.equal(onIos("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) CriOS/140", 5), true);
  assert.equal(onIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), true);
  assert.equal(onIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0), false);
  assert.equal(onIos("Mozilla/5.0 (Linux; Android 16) Chrome/140 Mobile", 5), false);
});
