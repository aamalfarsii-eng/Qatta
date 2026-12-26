// أول رسم: شاشة الدخول تصل جاهزة داخل HTML فتظهر قبل تنزيل الجافاسكربت.
// من له جلسة محفوظة (أو تجربة مفتوحة، أو واجهة إنجليزية تُترجم بعد التحميل) يرى شاشة الانتظار بدلها، فلا تومض له شاشة الدخول.

/** مفتاح جلسة Supabase في المتصفح */
export const AUTH_KEY = "qatta-auth";
export const LOCAL_DB_KEY = "qatta:v1:db";
export const DEMO_FLAG = "qatta-demo";

type Reader = { getItem(key: string): string | null };

export function hasStoredSession(local: Reader): boolean {
  return !!local.getItem(AUTH_KEY) || /"currentProfileId":"/.test(local.getItem(LOCAL_DB_KEY) ?? "");
}

/**
 * يُنفّذ في <head> قبل الرسم وبعد LANG_BOOT.
 * ويحفظ رقم الجوال المكتوب قبل أن تجهز الصفحة، لأن React يعيد الحقل فارغًا عند التشغيل.
 * ويمنع إرسال نموذج الدخول قبل أن تجهز الصفحة، حتى لا يضع المتصفح الرقم والرمز في الرابط.
 */
export const ENTRY_BOOT = `(function(){var d=document,h=d.documentElement;try{var l=localStorage;if(l.getItem("${AUTH_KEY}")||/"currentProfileId":"/.test(l.getItem("${LOCAL_DB_KEY}")||"")||sessionStorage.getItem("${DEMO_FLAG}")==="1"||h.lang==="en"||/access_token=|[?&]code=/.test(location.href))h.dataset.boot="splash";}catch(e){}d.addEventListener("submit",function(e){if(e.target.closest&&e.target.closest(".boot-login"))e.preventDefault();},true);d.addEventListener("input",function(e){var t=e.target;if(t.type==="tel"&&t.closest&&t.closest(".boot-login"))window.__earlyPhone=t.value;},true);})();`;

/** رقم كُتب قبل جاهزية الصفحة */
export function earlyPhone(): string {
  return (window as { __earlyPhone?: string }).__earlyPhone ?? "";
}
export function clearEarlyPhone(): void {
  delete (window as { __earlyPhone?: string }).__earlyPhone;
}

/** عند إعادة التشغيل من داخل التطبيق (فتح التجربة) نعرض شاشة الانتظار */
export function showSplash(): void {
  document.documentElement.dataset.boot = "splash";
}
