// جسر تطبيق حسبة على الجوال (Capacitor). التطبيق يفتح الموقع المنشور، والإضافات الأصلية
// تنحقن من التطبيق نفسه، فكل دالة هنا تتحقق إن الإضافة موجودة وترجع للسلوك العادي لو ما هي موجودة
// (في المتصفح أو في نسخة تطبيق قديمة).

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  isPluginAvailable?: (name: string) => boolean;
  registerPlugin?: (name: string) => unknown;
  getPlatform?: () => string;
  Plugins?: Record<string, unknown>;
}

function cap(): CapacitorGlobal | null {
  if (typeof window === "undefined") return null;
  const c = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return c?.isNativePlatform?.() ? c : null;
}

export function isNative(): boolean {
  return cap() != null;
}

const cache = new Map<string, unknown>();
export function nativePlugin<T>(name: string): T | null {
  const c = cap();
  if (!c) return null;
  if (cache.has(name)) return cache.get(name) as T;
  if (c.isPluginAvailable && !c.isPluginAvailable(name)) return null;
  const p = (c.Plugins?.[name] ?? c.registerPlugin?.(name)) as T | undefined;
  if (p) cache.set(name, p);
  return p ?? null;
}

interface FilesystemPlugin {
  writeFile(o: { path: string; data: string; directory: string; recursive?: boolean }): Promise<{ uri: string }>;
}
interface SharePlugin {
  share(o: { title?: string; text?: string; url?: string; files?: string[]; dialogTitle?: string }): Promise<unknown>;
}
interface PrinterPlugin {
  printHtml(o: { html: string; name?: string }): Promise<void>;
}
interface HapticsPlugin {
  impact(o: { style: "LIGHT" | "MEDIUM" | "HEAVY" }): Promise<void>;
  notification(o: { type: "SUCCESS" | "WARNING" | "ERROR" }): Promise<void>;
}

interface AppPlugin {
  addListener(ev: "appUrlOpen", cb: (e: { url: string }) => void): Promise<unknown>;
  getLaunchUrl(): Promise<{ url?: string } | undefined>;
}

/** رابط من حسبة (رابط مشاركة أو حدث) انفتح في التطبيق: نرجّع المسار داخل الموقع، أو null لو من موقع ثاني */
export function inAppPath(url: string, host: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.host !== host) return null;
    return u.pathname + u.search + u.hash;
  } catch {
    return null;
  }
}

/** اسم ملف آمن لنظام الملفات */
export function safeFileName(name: string): string {
  const clean = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim();
  return clean.slice(0, 120) || "hasba";
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ""));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** يحفظ الملف في التطبيق ويفتح قائمة المشاركة (حفظ في الملفات، واتساب، بريد…). يرجع false لو ما فيه إضافة */
export async function shareFile(blob: Blob, name: string): Promise<boolean> {
  const fs = nativePlugin<FilesystemPlugin>("Filesystem");
  const share = nativePlugin<SharePlugin>("Share");
  if (!fs || !share) return false;
  const file = safeFileName(name);
  const { uri } = await fs.writeFile({ path: `exports/${file}`, data: await toBase64(blob), directory: "CACHE", recursive: true });
  try {
    await share.share({ title: file, files: [uri], dialogTitle: file });
  } catch {
    /* المستخدم قفل قائمة المشاركة */
  }
  return true;
}

/** طباعة أو حفظ PDF من نافذة الطباعة في الجوال */
export async function nativePrint(html: string, name?: string): Promise<boolean> {
  const p = nativePlugin<PrinterPlugin>("Printer");
  if (!p) return false;
  await p.printHtml({ html, name: name ? safeFileName(name) : "حسبة" });
  return true;
}

let lastTap = 0;
export function haptic(kind: "tap" | "success" | "warning" = "tap"): void {
  const h = nativePlugin<HapticsPlugin>("Haptics");
  if (!h) return;
  if (kind === "tap") {
    const now = Date.now();
    if (now - lastTap < 90) return;
    lastTap = now;
    void h.impact({ style: "LIGHT" }).catch(() => {});
  } else void h.notification({ type: kind === "success" ? "SUCCESS" : "WARNING" }).catch(() => {});
}

/** هل الرابط ملف ينزل (blob أو data أو رابط عليه download) */
export function downloadTarget(a: HTMLAnchorElement): { href: string; name: string } | null {
  if (!a.hasAttribute("download")) return null;
  const href = a.href;
  if (!href) return null;
  const name = a.getAttribute("download") || decodeURIComponent(href.split("/").pop()?.split("?")[0] ?? "") || "hasba";
  return { href, name };
}

async function shareHref(href: string, name: string): Promise<void> {
  try {
    const blob = await (await fetch(href)).blob();
    if (!(await shareFile(blob, name))) window.location.assign(href);
  } catch {
    // الرابط ما ينقرى من هنا: نخلي النظام يفتحه
    window.open(href, "_blank");
  }
}

let installed = false;
/**
 * داخل التطبيق: متصفح الجوال الداخلي ما ينزّل الملفات ولا يفتح نوافذ فاضية للطباعة.
 * نحوّل التنزيل إلى قائمة المشاركة، ونمنع النافذة الفاضية حتى ترجع الصفحة لبديلها.
 */
export function installNativeBridge(): void {
  if (installed || !isNative()) return;
  installed = true;
  const canShare = !!nativePlugin("Share") && !!nativePlugin("Filesystem");

  if (canShare) {
    // التنزيل من الكود: a.click() على رابط فيه download
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      const t = downloadTarget(this);
      if (!t) return click.call(this);
      void shareHref(t.href, t.name);
    };
    // التنزيل بلمسة المستخدم على رابط فيه download
    document.addEventListener(
      "click",
      (e) => {
        const a = (e.target as Element | null)?.closest?.("a");
        if (!(a instanceof HTMLAnchorElement)) return;
        const t = downloadTarget(a);
        if (!t) return;
        e.preventDefault();
        void shareHref(t.href, t.name);
      },
      true,
    );
  }

  // نافذة فاضية (للطباعة أو قبل انتظار رابط) تمسح صفحة التطبيق نفسها، فنرجع null والكود ياخذ البديل
  const open = window.open.bind(window);
  window.open = ((url?: string | URL, target?: string, features?: string) => {
    const u = url == null ? "" : String(url);
    if (!u || u === "about:blank") return null;
    return open(u, target, features);
  }) as typeof window.open;

  // روابط حسبة (المشاركة، الأحداث، اختصارات الأيقونة) تنفتح داخل التطبيق
  const app = nativePlugin<AppPlugin>("App");
  if (app) {
    const go = (url?: string) => {
      const path = url ? inAppPath(url, window.location.host) : null;
      if (path && path !== window.location.pathname + window.location.search + window.location.hash) window.location.assign(path);
    };
    void app.addListener("appUrlOpen", (e) => go(e.url));
    const k = "hasba.launchUrl";
    void app.getLaunchUrl().then((r) => {
      // رابط التشغيل يبقى نفسه بعد ما ننتقل له، فننفّذه مرة وحدة
      if (!r?.url || sessionStorage.getItem(k) === r.url) return;
      sessionStorage.setItem(k, r.url);
      go(r.url);
    }).catch(() => {});
  }

  // اهتزاز خفيف مع الأزرار
  document.addEventListener(
    "pointerdown",
    (e) => {
      const el = (e.target as Element | null)?.closest?.("button, a, [role=button], .press");
      if (el && !(el as HTMLButtonElement).disabled) haptic("tap");
    },
    { passive: true, capture: true },
  );
}
