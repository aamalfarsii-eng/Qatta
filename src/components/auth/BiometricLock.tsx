"use client";

// شاشة القفل بالبصمة داخل تطبيق الجوال: تطلع عند فتح التطبيق، وعند الرجوع له بعد دقيقة أو أكثر
import { useCallback, useEffect, useRef, useState } from "react";
import { BIO_CHANGED_EVENT, bioLockEnabled, bioSupport, inNativeApp, setBioLock, shouldRelock, verifyBio } from "@/lib/biometric";
import { BrandSignature } from "../brand/BrandMark";
import { Icon } from "../Icon";

export function BiometricLock() {
  // null: لسه ما تقرر (الصفحة تبقى مخفية لو BIO_BOOT أخفاها)
  const [locked, setLocked] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const prompting = useRef(false);
  const hiddenAt = useRef<number | null>(null);

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    setFailed(false);
    const s = await bioSupport();
    if (s.state !== "ready") {
      // البصمة انشالت من الجوال أو التطبيق ما يدعمها: نطفي القفل بدل ما نقفل صاحب الحساب برا
      setBioLock(false);
      setLocked(false);
      prompting.current = false;
      return;
    }
    const ok = await verifyBio("افتح حسبة");
    // نافذة البصمة تخفي الصفحة لحظة؛ ما نحسبها خروج من التطبيق
    hiddenAt.current = null;
    prompting.current = false;
    if (ok) setLocked(false);
    else setFailed(true);
  }, []);

  useEffect(() => {
    if (!inNativeApp() || !bioLockEnabled()) {
      setLocked(false);
      return;
    }
    setLocked(true);
    void unlock();
  }, [unlock]);

  useEffect(() => {
    if (!inNativeApp()) return;
    const onVis = () => {
      if (prompting.current || !bioLockEnabled()) return;
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now();
        return;
      }
      if (shouldRelock(hiddenAt.current, Date.now())) {
        setLocked(true);
        void unlock();
      }
      hiddenAt.current = null;
    };
    const onChange = () => {
      if (!bioLockEnabled()) setLocked(false);
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener(BIO_CHANGED_EVENT, onChange);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener(BIO_CHANGED_EVENT, onChange);
    };
  }, [unlock]);

  // الصفحة مخفية من أول رسم (BIO_BOOT) لين يتقرر القفل
  useEffect(() => {
    if (locked != null) document.documentElement.classList.toggle("bio-locked", locked);
  }, [locked]);

  if (!locked) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="حسبة مقفلة" className="bio-lock hero-bg fixed inset-0 z-[1000] flex flex-col items-center justify-center gap-6 p-8 text-center text-white">
      <BrandSignature />
      <div className="grid size-20 place-items-center rounded-full bg-white/15">
        <Icon name="lock" size={36} />
      </div>
      <div className="space-y-1">
        <p className="text-lg font-bold">حسبة مقفلة</p>
        <p className="text-sm text-teal-100">{failed ? "ما تم التحقق. جرّب مرة ثانية." : "افتحها ببصمتك أو وجهك"}</p>
      </div>
      <button type="button" className="press w-full max-w-xs rounded-2xl bg-white px-4 py-3.5 text-base font-bold text-[#112e52]" onClick={() => void unlock()}>
        افتح
      </button>
    </div>
  );
}
