"use client";

// جدار المعرض: طبقتان من ضوء الماء تتحركان ببطء خلف كل الصفحات،
// وبقعة ضوء تتبع المؤشر فوق البطاقات (اللوحات). زخرفة فقط، مخفية عن قارئ الشاشة.

import { useEffect } from "react";

export function GalleryWall() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const el = (e.target as Element | null)?.closest?.(".frame") as HTMLElement | null;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
      });
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      document.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div aria-hidden className="gallery-wall">
      <span className="caustic c1" />
      <span className="caustic c2" />
    </div>
  );
}
