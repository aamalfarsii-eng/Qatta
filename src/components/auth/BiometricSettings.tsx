"use client";

// إعداد القفل بالبصمة من «حسابي». يظهر داخل تطبيق الجوال فقط
import { useEffect, useState } from "react";
import { ANDROID_APK_URL, bioLockEnabled, bioSupport, markUnlocked, nativePlatform, setBioLock, verifyBio, type BioSupport } from "@/lib/biometric";
import { Toggle } from "../ui";

export function BiometricSettings() {
  const [state, setState] = useState<BioSupport | null>(null);
  const [face, setFace] = useState(false);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setOn(bioLockEnabled());
    void bioSupport().then((s) => {
      setState(s.state);
      setFace(s.face);
    });
  }, []);

  if (state == null) return <p className="text-sm text-ink-500">لحظة…</p>;
  if (state === "web") return <p className="rounded-xl bg-sand-100 px-3 py-2 text-sm">القفل بالبصمة متاح في تطبيق حسبة على الجوال.</p>;
  if (state === "old-app")
    return (
      <div className="space-y-3">
        <p className="rounded-xl bg-sand-100 px-3 py-2 text-sm">نسختك من التطبيق قديمة وما فيها البصمة. نزّل آخر نسخة وثبّتها فوق الحالية، وبياناتك تبقى.</p>
        {nativePlatform() === "android" && (
          <a href={ANDROID_APK_URL} className="press block rounded-xl bg-teal-700 px-4 py-3 text-center text-sm font-bold text-white">
            نزّل آخر نسخة
          </a>
        )}
      </div>
    );
  if (state === "unavailable")
    return <p className="rounded-xl bg-sand-100 px-3 py-2 text-sm">ما فيه بصمة أو وجه مسجّل في جوالك. سجّلها من إعدادات الجوال ثم ارجع هنا.</p>;

  const label = face ? "قفل حسبة بالوجه" : "قفل حسبة بالبصمة";
  return (
    <div className="space-y-3">
      <Toggle
        checked={on}
        label={label}
        hint="يطلبها لما تفتح التطبيق، ولما ترجع له بعد دقيقة"
        onChange={async (v) => {
          if (busy) return;
          setMsg(null);
          if (!v) {
            setBioLock(false);
            setOn(false);
            return;
          }
          setBusy(true);
          const ok = await verifyBio("فعّل القفل");
          setBusy(false);
          if (ok) {
            markUnlocked();
            setBioLock(true);
            setOn(true);
            setMsg("تم. حسبة الحين تنفتح ببصمتك.");
          } else setMsg("ما تم التحقق، القفل باقي مطفي.");
        }}
      />
      {msg && <p className="text-xs text-ink-700">{msg}</p>}
    </div>
  );
}
