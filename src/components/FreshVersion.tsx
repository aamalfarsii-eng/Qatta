"use client";

// عند الرجوع للصفحة: إن نُشرت نسخة أحدث نحدّثها وحدها، أو نعرض زرًا إن كان في يد صاحبها شيء.

import { useEffect, useState } from "react";
import { HANDS_FULL, newerBuild, updateNow } from "@/lib/appVersion";

/** نسخة حدّثنا لها من قبل: لا نعيد المحاولة إن رجعت الصفحة القديمة نفسها */
const TRIED = "qatta:build-tried";

export function FreshVersion() {
  const [build, setBuild] = useState<string | null>(null);
  useEffect(() => {
    let hiddenAt = 0, last = Date.now(), live = true;
    const onVis = async () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      if (Date.now() - last < 60_000) return;
      last = Date.now();
      const next = await newerBuild();
      if (!live || !next) return;
      try { if (sessionStorage.getItem(TRIED) === next) return; } catch { return; }
      if (updateNow(away, !!document.querySelector(HANDS_FULL))) reload(next);
      else setBuild(next);
    };
    const on = () => void onVis();
    document.addEventListener("visibilitychange", on);
    // صفحة مفتوحة طول الوقت ما يصلها visibilitychange، فتبقى قديمة بلا تنبيه
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") { hiddenAt = 0; on(); } }, 5 * 60_000);
    return () => { live = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", on); };
  }, []);
  if (!build) return null;
  return (
    <div role="status" className="safe-top pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center px-3 pt-2">
      <div className="pointer-events-auto flex w-full max-w-sm items-center gap-2 rounded-2xl bg-teal-900 py-1 pe-1 ps-4 text-sm text-white shadow-lg ring-1 ring-white/25">
        <span className="min-w-0 flex-1">نزلت نسخة جديدة من حسبة</span>
        <button type="button" onClick={() => reload(build)} className="press min-h-11 rounded-xl bg-white px-4 font-bold text-teal-900">حدّث</button>
        <button type="button" onClick={() => setBuild(null)} aria-label="لاحقًا" className="press min-h-11 min-w-11 rounded-xl text-lg">×</button>
      </div>
    </div>
  );
}

function reload(build: string) {
  try { sessionStorage.setItem(TRIED, build); } catch { /* التخزين ممنوع */ }
  window.location.reload();
}
