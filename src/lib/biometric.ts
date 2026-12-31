// قفل التطبيق بالبصمة أو الوجه، داخل تطبيق حسبة على الجوال فقط.
// التطبيق يفتح الموقع المنشور، والإضافة الأصلية (NativeBiometric) تنحقن من التطبيق نفسه.
// القفل طبقة على الجهاز: الحساب نفسه يبقى بجلسته، والقفل يمنع من يمسك الجوال مفتوح من فتح حسبة.

export const BIO_KEY = "hasba.bioLock";
/**
 * فتح التطبيق بالبصمة يبقى طول ما التطبيق شغال، حتى لو طلعت منه ورجعت أو انفتحت صفحة ثانية.
 * sessionStorage في التطبيق يبقى مع إعادة تحميل الصفحة، وينمسح لما ينقفل التطبيق، فالبصمة تنطلب عند الفتح من جديد فقط.
 */
export const BIO_SESSION_KEY = "hasba.bioOpen";
/** رابط آخر نسخة أندرويد (تُبنى تلقائياً من GitHub) */
export const ANDROID_APK_URL = "https://github.com/aamalfarsii-eng/qatta/releases/download/android/hisba.apk";
export const BIO_CHANGED_EVENT = "hasba:biolock";

interface AvailableResult {
  isAvailable: boolean;
  biometryType?: number;
  errorCode?: number;
}
interface NativeBiometricPlugin {
  isAvailable(o?: { useFallback?: boolean }): Promise<AvailableResult>;
  verifyIdentity(o?: { reason?: string; title?: string; subtitle?: string; description?: string; negativeButtonText?: string; useFallback?: boolean; fallbackTitle?: string; maxAttempts?: number }): Promise<void>;
}
interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  isPluginAvailable?: (name: string) => boolean;
  registerPlugin?: (name: string) => unknown;
  getPlatform?: () => string;
  Plugins?: Record<string, unknown>;
}

function capacitor(): CapacitorGlobal | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap?.isNativePlatform?.() ? cap : null;
}

/** داخل تطبيق الجوال؟ */
export function inNativeApp(): boolean {
  return capacitor() != null;
}

export function nativePlatform(): "android" | "ios" | null {
  const p = capacitor()?.getPlatform?.();
  return p === "android" || p === "ios" ? p : null;
}

let plugin: NativeBiometricPlugin | null = null;
function bio(): NativeBiometricPlugin | null {
  if (plugin) return plugin;
  const cap = capacitor();
  if (!cap) return null;
  // نسخة التطبيق القديمة ما فيها الإضافة: لا نسجلها عشان ما نوهم إنها موجودة
  if (cap.isPluginAvailable && !cap.isPluginAvailable("NativeBiometric")) return null;
  plugin = (cap.Plugins?.NativeBiometric ?? cap.registerPlugin?.("NativeBiometric")) as NativeBiometricPlugin | null;
  return plugin;
}

export type BioSupport = "web" | "old-app" | "unavailable" | "ready";

/** وش وضع البصمة على هذا الجهاز */
export async function bioSupport(): Promise<{ state: BioSupport; face: boolean }> {
  if (!inNativeApp()) return { state: "web", face: false };
  const p = bio();
  if (!p) return { state: "old-app", face: false };
  try {
    const r = await p.isAvailable({ useFallback: true });
    // 2 = Face ID، 4 = بصمة الوجه في أندرويد
    const face = r.biometryType === 2 || r.biometryType === 4;
    return { state: r.isAvailable ? "ready" : "unavailable", face };
  } catch {
    return { state: "unavailable", face: false };
  }
}

export function bioLockEnabled(): boolean {
  try {
    return localStorage.getItem(BIO_KEY) === "1";
  } catch {
    return false;
  }
}

export function setBioLock(on: boolean): void {
  try {
    if (on) localStorage.setItem(BIO_KEY, "1");
    else localStorage.removeItem(BIO_KEY);
  } catch {
    /* التخزين ممنوع: يبقى القفل مطفي */
  }
  window.dispatchEvent(new Event(BIO_CHANGED_EVENT));
}

/** يطلب البصمة. يرجع true لو نجحت */
export async function verifyBio(reason = "افتح حسبة"): Promise<boolean> {
  const p = bio();
  if (!p) return false;
  try {
    await p.verifyIdentity({
      reason,
      title: "حسبة",
      subtitle: reason,
      negativeButtonText: "إلغاء",
      useFallback: true,
      fallbackTitle: "رمز الجوال",
      maxAttempts: 5,
    });
    return true;
  } catch {
    return false;
  }
}

type SessionStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const session = (): SessionStore | null => { try { return typeof window === "undefined" ? null : window.sessionStorage; } catch { return null; } };

/** هل انفتح التطبيق بالبصمة في هذا التشغيل؟ */
export function unlockedThisRun(store: Pick<Storage, "getItem"> | null = session()): boolean {
  try { return store?.getItem(BIO_SESSION_KEY) === "1"; } catch { return false; }
}
export function markUnlocked(store: SessionStore | null = session()): void {
  try { store?.setItem(BIO_SESSION_KEY, "1"); } catch { /* التخزين ممنوع */ }
}
/** الخروج من الحساب: الفتح الجاي يطلب البصمة */
export function forgetUnlock(store: SessionStore | null = session()): void {
  try { store?.removeItem(BIO_SESSION_KEY); } catch { /* التخزين ممنوع */ }
}

/** يخفي الصفحة قبل أول رسم لو القفل مفعّل، عشان ما يبان شي قبل البصمة */
export const BIO_BOOT = `(function(){try{var c=window.Capacitor;if(c&&c.isNativePlatform&&c.isNativePlatform()&&localStorage.getItem("${BIO_KEY}")==="1"&&sessionStorage.getItem("${BIO_SESSION_KEY}")!=="1")document.documentElement.classList.add("bio-locked");}catch(e){}})();`;
