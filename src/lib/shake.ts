// هز الجوال يفتح «قطة سريعة». داخل التطبيق يعمل وحده، وفي المتصفح يفعّله صاحبه مرة.
// الآيفون لا يعطي الصفحة حساس الحركة إلا بإذن يُطلب من ضغطة، وينساه مع كل فتح، فنجدده مع أول ضغطة.

const KEY = "hasba:shake";
type Gated = { requestPermission?: () => Promise<string> };
const sensor = () => (typeof window === "undefined" ? undefined : (window as unknown as { DeviceMotionEvent?: Gated }).DeviceMotionEvent);

/** جوال أو جهاز لمس فيه حساس حركة */
export const canShake = () => !!sensor() && window.matchMedia("(pointer: coarse)").matches;
/** الآيفون والآيباد يسألان صاحبهما، وغيرهما يسمح دون سؤال */
export const onIos = (ua = navigator.userAgent, touch = navigator.maxTouchPoints) => /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
/** الحساس وراء إذن */
export const asksForShake = () => typeof sensor()?.requestPermission === "function";

export function shakeWanted(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function saveShake(on: boolean) {
  try {
    if (on) window.localStorage.setItem(KEY, "1");
    else window.localStorage.removeItem(KEY);
  } catch { /* التخزين مقفل: يبقى الاختيار حتى إغلاق الصفحة */ }
}

/** يجب أن تُستدعى من ضغطة مباشرة. ترجع true إن سُمح بالحساس */
export async function allowShake(): Promise<boolean> {
  if (!asksForShake()) return !!sensor();
  try {
    return (await sensor()!.requestPermission!()) === "granted";
  } catch {
    return false;
  }
}
