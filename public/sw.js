/* عامل خدمة حسبة: يفتح التطبيق بدون اتصال.
   - الصفحات: الشبكة أولًا، وعند الانقطاع آخر نسخة محفوظة.
   - ملفات /_next/static: ثابتة بأسماء مختلفة لكل إصدار، فنقرأها من الكاش أولًا.
   - أي طلب لجهة أخرى (Supabase وغيره) أو غير GET يمر كما هو بدون تخزين. */
const VERSION = "qatta-sw-v1";
const SHELL = VERSION + "-shell";
const STATIC = VERSION + "-static";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(["/", "/icon-192.png"]).catch(() => {})).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("qatta-sw-") && !n.startsWith(VERSION)).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(
      caches.open(STATIC).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) c.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === "basic" && !url.search) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(url.pathname, copy)); }
          return res;
        })
        .catch(async () => (await caches.match(req)) || (await caches.match("/")) || Response.error()),
    );
  }
});
