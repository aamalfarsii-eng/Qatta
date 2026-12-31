import { test } from "node:test";
import assert from "node:assert/strict";
import { MOVED_BOOT, STAY_KEY } from "../src/lib/moved.ts";

function boot(url: string, o: { app?: boolean; pwa?: boolean; stay?: boolean } = {}) {
  const u = new URL(url);
  const html = { dataset: {} as Record<string, string> };
  let to = "";
  const location = { hostname: u.hostname, pathname: u.pathname, search: u.search, hash: u.hash, replace: (x: string) => { to = x; } };
  const window = o.app ? { Capacitor: { isNativePlatform: () => true } } : {};
  new Function("window", "location", "document", "sessionStorage", "navigator", "matchMedia", MOVED_BOOT)(
    window, location, { documentElement: html }, { getItem: (k: string) => (o.stay && k === STAY_KEY ? "1" : null) }, {}, () => ({ matches: !!o.pwa }));
  return { moved: html.dataset.moved, to };
}
const OLD = "https://qatta.allinlingo.com";

test("إعلان الانتقال على العنوان القديم فقط، ولكل طريقة فتح نسختها", () => {
  assert.deepEqual(boot("https://gethisba.com/"), { moved: undefined, to: "" });
  assert.deepEqual(boot("https://gethisba.com/share/abc"), { moved: undefined, to: "" });
  assert.equal(boot(OLD + "/").moved, "web");
  assert.equal(boot(OLD + "/", { pwa: true }).moved, "pwa");
  assert.equal(boot(OLD + "/?event=1", { app: true }).moved, "app");
  assert.equal(boot(OLD + "/", { stay: true }).moved, undefined);
});

test("روابط المشاركة القديمة تنتقل بكاملها في المتصفح، وتبقى داخل التطبيق القديم", () => {
  assert.deepEqual(boot(OLD + "/share/abc?x=1#d=y"), { moved: undefined, to: "https://gethisba.com/share/abc?x=1#d=y" });
  assert.equal(boot(OLD + "/join/T1", { stay: true }).to, "https://gethisba.com/join/T1");
  assert.deepEqual(boot(OLD + "/share/abc", { app: true }), { moved: undefined, to: "" });
  assert.equal(boot(OLD + "/shared").to, "");
});
