import assert from "node:assert/strict";
import { test } from "node:test";
import { NAV_H, navEdgeY, navPath } from "../src/lib/navShape.ts";

test("الانحناءة أعمق ما تكون تحت التبويب الفعّال وتختفي بعيدًا عنه", () => {
  assert.equal(navEdgeY(180, 360, 180), 29);
  assert.equal(navEdgeY(280, 360, 180), 0);
  assert.equal(navEdgeY(180, 360, 180, 0), 0);
});

test("الشكل متناظر بين اليمين واليسار (عربي وإنجليزي)", () => {
  for (let x = 0; x <= 360; x += 7) {
    assert.ok(Math.abs(navEdgeY(x, 360, 40) - navEdgeY(360 - x, 360, 320)) < 1e-9);
  }
});

test("المسار يبقى داخل الشريط حتى لو التبويب على الطرف", () => {
  for (const c of [25, 148, 271]) {
    const d = navPath(296, c);
    assert.match(d, /^M.*Z$/);
    assert.doesNotMatch(d, /NaN|Infinity/);
    for (let x = 0; x <= 296; x += 2) {
      const y = navEdgeY(x, 296, c);
      assert.ok(y >= 0 && y < NAV_H - 28, `${c}/${x}: ${y}`);
    }
  }
});
