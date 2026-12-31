// العنوان القديم qatta.allinlingo.com: التطبيق يبقى يعمل عليه، وفوقه إعلان «انتقلنا» حتى ينتقل الناس.
// صفحات المشاركة والانضمام والصفحات العامة تنتقل وحدها في المتصفح: ما فيها حساب محفوظ يضيع.

import { OLD_HOST } from "./supabase.ts";

export const NEW_SITE = "https://gethisba.com";
export const NEW_APK = "https://github.com/aamalfarsii-eng/qatta/releases/download/android/hisba.apk";
/** «أكمل هنا الآن»: يخفي الإعلان حتى يُفتح التطبيق من جديد */
export const STAY_KEY = "hasba.stayOld";
export const STAY_EVENT = "hasba:stay-old";

/**
 * يُنفّذ في <head> قبل الرسم، فلا تومض الشاشة القديمة قبل الإعلان.
 * data-moved: web متصفح، pwa أيقونة مثبتة من المتصفح، app تطبيق أندرويد القديم.
 */
export const MOVED_BOOT = `(function(){try{var l=location;if(l.hostname!=="${OLD_HOST}")return;var c=window.Capacitor,app=!!(window.androidBridge||(c&&c.isNativePlatform&&c.isNativePlatform()));if(/^\\/(share|join|privacy|terms|delete-account)(\\/|$)/.test(l.pathname)){if(!app)l.replace("${NEW_SITE}"+l.pathname+l.search+l.hash);return;}if(sessionStorage.getItem("${STAY_KEY}")==="1")return;document.documentElement.dataset.moved=app?"app":navigator.standalone===true||matchMedia("(display-mode: standalone)").matches?"pwa":"web";}catch(e){}})();`;
