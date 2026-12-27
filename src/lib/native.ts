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
  readFile(o: { path: string }): Promise<{ data: string | Blob }>;
}
interface ShareTargetPlugin {
  addListener(ev: "shareReceived", cb: (e: { title?: string; texts?: string[]; files?: { uri: string; name: string; mimeType: string }[] }) => void): Promise<unknown>;
}

/** ما وصل التطبيق من «مشاركة» في تطبيق ثاني (صورة فاتورة، PDF، رسالة بنك) */
export interface IncomingShare {
  files: File[];
  text: string;
}
export const SHARE_IN_EVENT = "hasba:share-in";
/** آخر مشاركة لم تُعالج بعد (لو وصلت قبل تسجيل الدخول) */
export let pendingShare: IncomingShare | null = null;
export function takePendingShare(): IncomingShare | null {
  const s = pendingShare;
  pendingShare = null;
  return s;
}
/** يسلّم نصًا أو ملفات لشاشة الفواتير كأنها وصلت بالمشاركة (مثلًا رمز QR ضريبي ممسوح) */
export function deliverShare(s: IncomingShare): void {
  pendingShare = s;
  window.dispatchEvent(new Event(SHARE_IN_EVENT));
}

const SHARE_TYPES = /^(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf)$/i;
const MAX_SHARE_BYTES = 15 * 1024 * 1024;

function b64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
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

export const OLD_HOST = "qatta.allinlingo.com";

/** رابط من حسبة (رابط مشاركة أو حدث) انفتح في التطبيق: نرجّع المسار داخل الموقع، أو null لو من موقع ثاني */
export function inAppPath(url: string, host: string): string | null {
  try {
    const u = new URL(url);
    // الدومين القديم يبقى يفتح التطبيق، فروابط المشاركة القديمة ما تضيع
    if (u.protocol !== "https:" || (u.host !== host && u.host !== OLD_HOST)) return null;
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
/** اهتزاز أصلي داخل التطبيق. يرجع false خارج التطبيق عشان يستخدم المتصفح بديله */
export function haptic(kind: "tap" | "success" | "warning" = "tap"): boolean {
  const h = nativePlugin<HapticsPlugin>("Haptics");
  if (!h) return false;
  if (kind === "tap") {
    const now = Date.now();
    if (now - lastTap < 90) return true;
    lastTap = now;
    void h.impact({ style: "LIGHT" }).catch(() => {});
  } else void h.notification({ type: kind === "success" ? "SUCCESS" : "WARNING" }).catch(() => {});
  return true;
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

  // «شارك إلى حسبة» من أي تطبيق: صور وملفات PDF ونصوص (رسائل البنك)
  const target = nativePlugin<ShareTargetPlugin>("CapacitorShareTarget");
  const fsys = nativePlugin<FilesystemPlugin>("Filesystem");
  if (target && fsys) {
    void target.addListener("shareReceived", async (e) => {
      const files: File[] = [];
      for (const f of (e.files ?? []).slice(0, 10)) {
        if (!SHARE_TYPES.test(f.mimeType)) continue;
        try {
          const { data } = await fsys.readFile({ path: f.uri });
          const blob = typeof data === "string" ? b64ToBlob(data, f.mimeType) : data;
          if (blob.size <= MAX_SHARE_BYTES) files.push(new File([blob], safeFileName(f.name || "receipt"), { type: f.mimeType }));
        } catch {
          /* ملف ما ينقرى: نتخطاه */
        }
      }
      const text = (e.texts ?? []).join("\n").trim().slice(0, 4000);
      if (!files.length && !text) return;
      pendingShare = { files, text };
      window.dispatchEvent(new Event(SHARE_IN_EVENT));
    });
  }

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
}
