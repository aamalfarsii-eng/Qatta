import { useEffect, useRef } from "react";
import { pushBack } from "./backStack";

/** زر رجوع الجوال ينفّذ خطوة الرجوع في الشاشة نفسها، ويبقى مسجّلًا ما دامت الشاشة مفتوحة (فاتورة ثم القائمة مثلًا) */
export function useBackStep(back: () => void | Promise<void>) {
  const latest = useRef(back);
  latest.current = back;
  useEffect(() => {
    let open = true;
    let release: (() => void) | undefined;
    const arm = () => {
      if (!open) return;
      release = pushBack(() => {
        release = undefined;
        void Promise.resolve(latest.current()).finally(() => setTimeout(arm, 0));
      });
    };
    arm();
    return () => { open = false; release?.(); };
  }, []);
}
