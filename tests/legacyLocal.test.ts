import { test } from "node:test";
import assert from "node:assert/strict";
import { legacyExport, legacySummary } from "../src/lib/legacyLocal.ts";

test("legacySummary ignores empty or broken data", () => {
  assert.equal(legacySummary(null), null);
  assert.equal(legacySummary("{bad"), null);
  assert.equal(legacySummary(JSON.stringify({ version: 1, profiles: [], bundles: {} })), null);
});

test("legacySummary counts events and names", () => {
  const raw = JSON.stringify({ profiles: [{ id: "p" }], bundles: { a: { event: { name: "رحلة أبها" } }, b: { event: {} } } });
  assert.deepEqual(legacySummary(raw), { events: 2, profiles: 1, names: ["رحلة أبها"] });
});

test("legacyExport strips password hashes", () => {
  const out = JSON.parse(legacyExport(JSON.stringify({ profiles: [], bundles: {}, secrets: { p: { salt: "s", hash: "h" } } })));
  assert.equal(out.data.secrets, undefined);
  assert.equal(out.source, "local-v1");
});
