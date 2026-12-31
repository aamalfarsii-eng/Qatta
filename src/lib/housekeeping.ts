// تنظيف تلقائي هادئ: يشيل من المتصفح بقايا التطبيق اللي ما عاد لها لزوم،
// ولا يلمس أبداً بيانات الأحداث أو الميزانية أو تسجيل الدخول.

/** مفاتيح فيها بيانات حقيقية أو إعدادات: ممنوع حذفها */
export const PROTECTED_KEYS = new Set([
  "qatta:v1:db", // الأحداث في الوضع المحلي
  "qatta-plan-v1", // ميزانية البيت في الوضع المحلي
  "qatta:theme",
  "qatta:theme2",
  "qatta-section",
  "qatta-monthly-tab",
  "qatta-plan-active",
  "qatta-plan-snap", // نسخة سريعة من مصروف البيت لفتح أسرع
  "qatta-events-snap", // آخر قائمة أحداث معروفة لفتح أسرع
  "qatta:housekeeping",
  "qatta:demo:db", // بيانات وضع التجربة (تُمسح عند الخروج منه)
  "qatta-fx-cache", // آخر أسعار صرف لاستخدامها دون إنترنت
  "qatta:lang", // لغة الواجهة
  "qatta:alert-prefs", // إعدادات التنبيهات
  "qatta:push-user", // الحساب الذي فعّل إشعارات هذا الجهاز
]);

const SEEN_PREFIX = "qatta-plan-seen-";
const SHARE_ME = /^qatta:share:[^:]+:me$/;
const LAST_RUN_KEY = "qatta:housekeeping";
const DAY = 24 * 60 * 60 * 1000;

/**
 * يرجع المفاتيح اللي ينفع تنحذف:
 * - آخر قراءة لميزانية بيت ما عدت عضو فيه (لو عرفنا قائمة البيوت)
 * - أي مفتاح قديم يبدأ بـ qatta ما يستخدمه التطبيق الآن
 * لا يرجع أبداً مفتاحاً محمياً، ولا مفاتيح Supabase أو غيرها.
 */
export function staleKeys(keys: string[], opts: { householdIds?: string[] } = {}): string[] {
  const households = opts.householdIds ? new Set(opts.householdIds) : null;
  return keys.filter((k) => {
    if (PROTECTED_KEYS.has(k)) return false;
    if (k.startsWith(SEEN_PREFIX)) return households ? !households.has(k.slice(SEEN_PREFIX.length)) : false;
    if (SHARE_ME.test(k)) return false; // اختيار "أنا مين" في صفحة المشاركة
    if (k.startsWith("qatta:outbox")) return false; // تعديلات لم تُرسل بعد (دون اتصال): حذفها يضيّعها
    if (k.startsWith("qatta:otp:")) return false; // حدود إرسال رسائل SMS (حماية من الإساءة)
    if (/^qatta-auth/i.test(k)) return false; // جلسة تسجيل الدخول (Supabase storageKey)
    return /^qatta[:\-_]/i.test(k);
  });
}

function allKeys(): string[] {
  const out: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k) out.push(k);
  }
  return out;
}

/** حذف آخر-قراءة لبيوت ما عاد المستخدم فيها (تُستدعى بعد تحميل قائمة البيوت) */
export function pruneHouseholdMarks(householdIds: string[]): void {
  if (typeof window === "undefined") return;
  try {
    for (const k of staleKeys(allKeys(), { householdIds }).filter((x) => x.startsWith(SEEN_PREFIX))) window.localStorage.removeItem(k);
  } catch {
    /* المتصفح يمنع التخزين: لا شيء */
  }
}

/** مرة في اليوم بوقت فراغ المتصفح: بقايا التخزين، وأي كاش قديم من عامل خدمة سابق */
export function runHousekeeping(): void {
  if (typeof window === "undefined") return;
  const go = async () => {
    try {
      const last = Number(window.localStorage.getItem(LAST_RUN_KEY) || 0);
      if (Date.now() - last < DAY) return;
      window.localStorage.setItem(LAST_RUN_KEY, String(Date.now()));
      for (const k of staleKeys(allKeys())) window.localStorage.removeItem(k);
      // عامل الخدمة الوحيد المعتمد هو /sw.js بكاشات qatta-sw-*، وأي شيء غيره بقايا قديمة
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.filter((r) => !(r.active?.scriptURL ?? r.installing?.scriptURL ?? r.waiting?.scriptURL ?? "").endsWith("/sw.js")).map((r) => r.unregister()));
      }
      if ("caches" in window) {
        const names = await caches.keys();
        await Promise.all(names.filter((n) => !n.startsWith("qatta-sw-")).map((n) => caches.delete(n)));
      }
    } catch {
      /* تنظيف اختياري: أي خطأ يُتجاهل */
    }
  };
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(() => void go(), { timeout: 8000 });
  else setTimeout(() => void go(), 3000);
}
