/* عامل خدمة حسبة: يفتح التطبيق بدون اتصال.
   - الصفحات: الشبكة أولًا، وعند الانقطاع آخر نسخة محفوظة.
   - ملفات /_next/static: ثابتة بأسماء مختلفة لكل إصدار، فنقرأها من الكاش أولًا.
   - أي طلب لجهة أخرى (Supabase وغيره) أو غير GET يمر كما هو بدون تخزين. */
const VERSION = "qatta-sw-v7";
const SHELL = VERSION + "-shell";
const STATIC = VERSION + "-static";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(["/", "/icon-192.png?v=7"]).catch(() => {})).then(() => self.skipWaiting()));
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

// إشعارات الجهاز: تُعرض ما لم يكن التطبيق مفتوحًا أمام المستخدم، والضغط يفتح الحدث.
// سفاري يسحب الإذن إذا وصل إشعار ولم يُعرض، فنعرضه فيه دائمًا.
const SAFARI = /AppleWebKit/.test(self.navigator?.userAgent || "") && !/Chrome|Chromium|Edg/.test(self.navigator.userAgent);
const appWindow = (list) => list.find((c) => { const u = new URL(c.url); return u.origin === self.location.origin && u.pathname === "/"; });

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      if (!SAFARI && !d.always && list.some((c) => c.visibilityState === "visible" && c.focused)) return;
      const shown = self.registration.showNotification(d.title || "حسبة", {
        body: d.body || "", tag: d.tag || undefined, renotify: !!d.tag, icon: "/icon-192.png?v=7", badge: "/badge-96.png",
        dir: "auto", data: { url: d.url || "/" },
      });
      if (!d.always) return shown;
      // الإشعار التجريبي: نخبر الصفحة هل وصل وعُرض، فيعرف صاحبها أين المشكلة
      const tell = (ok) => list.forEach((c) => c.postMessage({ type: "qatta-push-test", ok }));
      // قبول المتصفح للإشعار لا يعني ظهوره: نتأكد أنه موجود فعلًا بين إشعارات الجهاز.
      // في أندرويد هذه القائمة تُقرأ من سجل كروم لا من الشاشة، فلا تثبت الظهور، والصفحة تسأل صاحب الجهاز
      const listed = async () => {
        await new Promise((r) => setTimeout(r, 1000));
        return SAFARI || (await self.registration.getNotifications({ tag: d.tag })).length > 0;
      };
      return shown.then(listed).then(tell, () => tell(false));
    }),
  );
});

// نطلب من الصفحة المفتوحة فتح الحدث بنفسها حتى تحفظ ما بيد المستخدم. وإن لم ترد (نسخة قديمة) ننقلها
const askPage = (client, url) => new Promise((done) => {
  const ch = new MessageChannel();
  const timer = setTimeout(() => done(false), 1500);
  ch.port1.onmessage = () => { clearTimeout(timer); done(true); };
  client.postMessage({ type: "qatta-open", url }, [ch.port2]);
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (list) => {
      const same = appWindow(list);
      if (!same) return self.clients.openWindow(url);
      const client = (await same.focus().catch(() => null)) || same;
      if (url === new URL("/", self.location.origin).href || (await askPage(client, url))) return;
      return client.navigate(url).catch(() => {});
    }),
  );
});

// المتصفح جدّد الاشتراك: نشترك بنفس المفتاح، والتطبيق يحفظ العنوان الجديد عند أول فتح
self.addEventListener("pushsubscriptionchange", (e) => {
  const key = e.oldSubscription?.options?.applicationServerKey;
  if (!e.newSubscription && key) e.waitUntil(self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch(() => {}));
});
