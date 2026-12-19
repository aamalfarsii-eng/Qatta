"use client";

// عرض الصورة بحجم الشاشة داخل التطبيق، مع السابق والتالي وزر رجوع يقفل العارض

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { pushBack } from "@/lib/backStack";
import { Icon } from "./Icon";

export function PhotoViewer({ urls, start = 0, onClose }: { urls: string[]; start?: number; onClose: () => void }) {
  const [i, setI] = useState(Math.min(Math.max(0, start), urls.length - 1));
  const release = useRef<(() => void) | null>(null);
  const done = useRef(onClose);
  done.current = onClose;
  const touch = useRef<number | null>(null);

  useEffect(() => {
    release.current = pushBack(() => { release.current = null; done.current(); });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      const r = release.current;
      release.current = null;
      r?.();
    };
  }, []);

  const close = () => {
    const r = release.current;
    release.current = null;
    r?.();
    done.current();
  };
  const step = (d: number) => setI((x) => (x + d + urls.length) % urls.length);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowLeft") step(1);
      else if (e.key === "ArrowRight") step(-1);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urls.length]);

  if (typeof document === "undefined" || !urls.length) return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="عرض الصورة" className="safe-top fixed inset-0 z-[230] flex flex-col bg-[#0b1622] text-white">
      <div className="flex items-center gap-2 p-3">
        <button type="button" onClick={close} className="press inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white/12 px-3 font-bold">
          <Icon name="back" size={17} />
          رجوع
        </button>
        {urls.length > 1 && <span className="num ms-auto text-sm text-white/80">{i + 1} / {urls.length}</span>}
      </div>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center p-2"
        onTouchStart={(e) => { touch.current = e.touches[0]?.clientX ?? null; }}
        onTouchEnd={(e) => {
          const s = touch.current; touch.current = null;
          const x = e.changedTouches[0]?.clientX;
          if (s == null || x == null || Math.abs(x - s) < 50 || urls.length < 2) return;
          step(x < s ? 1 : -1);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={urls[i]} alt="" className="max-h-full max-w-full rounded-xl object-contain" />
        {urls.length > 1 && (
          <>
            <button type="button" aria-label="الصورة السابقة" onClick={() => step(-1)} className="press absolute start-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-2xl">‹</button>
            <button type="button" aria-label="الصورة التالية" onClick={() => step(1)} className="press absolute end-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-2xl">›</button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
