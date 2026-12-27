import { test } from "node:test";
import assert from "node:assert/strict";
import { pushWidget, type WidgetData } from "../src/lib/widget.ts";

const base: WidgetData = { eventId: "e1", title: "رحلة أبها", label: "المتبقي", amount: "1,770 ر.س", caption: "", pct: 73.4, over: false, rtl: true, quick: "قطة", scan: "امسح", empty: "افتح" };

test("الودجت: خارج التطبيق ما يرسل شي", () => {
  assert.equal(pushWidget(base), false);
});

test("الودجت: يرسل مرة لكل تغيير، والنسبة مقصوصة ومقرّبة", async () => {
  const sent: WidgetData[] = [];
  (globalThis as { window?: unknown }).window = {
    Capacitor: {
      isNativePlatform: () => true,
      isPluginAvailable: (n: string) => n === "HisbaWidget",
      Plugins: { HisbaWidget: { update: async (o: WidgetData) => void sent.push(o) } },
      registerPlugin: () => ({ update: async (o: WidgetData) => void sent.push(o) }),
    },
  };
  assert.equal(pushWidget(base), true);
  pushWidget(base);
  pushWidget({ ...base, pct: 140 });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(sent.length, 2);
  assert.equal(sent[0].pct, 73);
  assert.equal(sent[1].pct, 100);
});
