/* عامل خدمة حسبة: يفتح التطبيق بدون اتصال.
   - الصفحات: الشبكة أولًا، وعند الانقطاع آخر نسخة محفوظة.
   - ملفات /_next/static: ثابتة بأسماء مختلفة لكل إصدار، فنقرأها من الكاش أولًا.
   - أي طلب لجهة أخرى (Supabase وغيره) أو غير GET يمر كما هو بدون تخزين. */
const VERSION = "qatta-sw-v2";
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

// إشعارات الجهاز: تُعرض ما لم يكن التطبيق مفتوحًا أمام المستخدم، والضغط يفتح الحدث
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      if (list.some((c) => c.visibilityState === "visible" && c.focused)) return;
      return self.registration.showNotification(d.title || "حسبة", {
        body: d.body || "", tag: d.tag || undefined, renotify: !!d.tag, icon: "/icon-192.png", badge: "/icon-192.png",
        dir: "auto", data: { url: d.url || "/" },
      });
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const same = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (same) return same.navigate(url).then((c) => (c || same).focus()).catch(() => same.focus());
      return self.clients.openWindow(url);
    }),
  );
});
