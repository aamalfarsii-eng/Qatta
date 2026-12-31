"use client";

// إعلان «انتقلنا» على العنوان القديم فقط. موجود في HTML ومخفي، ويظهره MOVED_BOOT قبل أول رسم.
// الصور خلفيات CSS، فلا تُحمّل لمن يفتح العنوان الجديد.
import { NEW_APK, NEW_SITE, STAY_EVENT, STAY_KEY } from "@/lib/moved";
import { LightLogo } from "./brand/LightLogo";

const Steps = ({ on, items }: { on: "app" | "pwa"; items: string[] }) => (
  <ol className={`moved-steps moved-${on}`}>{items.map((s) => <li key={s}><span>{s}</span></li>)}</ol>
);

export function MovedNotice() {
  const stay = () => {
    try { sessionStorage.setItem(STAY_KEY, "1"); } catch { /* التخزين ممنوع: يختفي في هذه المرة فقط */ }
    delete document.documentElement.dataset.moved;
    window.dispatchEvent(new Event(STAY_EVENT));
  };
  return (
    <div className="moved" role="dialog" aria-modal="true" aria-labelledby="moved-title">
      <div aria-hidden className="moved-scene"><i className="moved-moon" /><i className="moved-off" /><i className="moved-on" /></div>
      <div className="moved-logo"><LightLogo /></div>
      <div className="moved-body">
        <h1 id="moved-title">حسبة انتقلت لبيتها الجديد</h1>
        <p className="moved-address" dir="ltr" translate="no"><s>qatta.allinlingo.com</s><b>gethisba.com</b></p>
        <p className="moved-text"><span>حسابك وبياناتك كلها هناك.</span> <span className="moved-web">ادخل بنفس رقمك ورمزك.</span></p>
        <Steps on="app" items={["نزّل التطبيق الجديد وثبّته", "ادخل بنفس رقمك ورمزك", "احذف التطبيق القديم"]} />
        <Steps on="pwa" items={["افتح العنوان الجديد وادخل برقمك ورمزك", "من قائمة المتصفح اختر «إضافة إلى الشاشة الرئيسية»", "احذف الأيقونة القديمة"]} />
        <a className="moved-go moved-app" href={NEW_APK}>نزّل التطبيق الجديد</a>
        <a className="moved-go moved-site" href={NEW_SITE} onClick={(e) => { e.currentTarget.href = NEW_SITE + location.pathname + location.search + location.hash; }}>افتح حسبة الجديدة</a>
        <button type="button" className="moved-stay" onClick={stay}>أكمل هنا الآن</button>
      </div>
    </div>
  );
}
