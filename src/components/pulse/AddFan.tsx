"use client";
// زر + في الصفحات الرئيسية: يفتح مروحة اختصارات بمقاسات مختلفة، بالشكل الزجاجي.
// المصروف أكبر زر لأنه الأكثر استخدام. الضغط برا أو على + أو Esc يسكّرها.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon, type IconName } from "../Icon";
import { t } from "@/lib/i18n";

export interface FanItem { key: string; label: string; icon: IconName; size: "big" | "mid" | "small"; color: string; run: () => void }

const SIZE = { big: 104, mid: 86, small: 76 } as const;

/** مركز كل زر على الشاشة. تحت (الجوال): قوس فوق زر +. فوق (قائمة الكمبيوتر): مجموعة جنب القائمة تنزل لتحت */
function spots(sizes: number[], anchor: DOMRect, rtl: boolean) {
  const cx = anchor.left + anchor.width / 2, cy = anchor.top + anchor.height / 2;
  const n = sizes.length;
  if (anchor.top > window.innerHeight / 2) {
    return sizes.map((_, i) => {
      const f = n === 1 ? 0.5 : i / (n - 1);
      const a = ((rtl ? 25 + f * 130 : 155 - f * 130) * Math.PI) / 180;
      return { x: cx + Math.cos(a) * 138, y: cy - Math.sin(a) * 138 };
    });
  }
  // صفين من زرين، يبدأ من حافة القائمة لجهة المحتوى، بدون تداخل
  const gap = 12, edge = rtl ? anchor.left - 16 : anchor.right + 16, dir = rtl ? -1 : 1;
  const out: { x: number; y: number }[] = [];
  let rowTop = anchor.top, along = 0, rowH = 0;
  sizes.forEach((s, i) => {
    if (i > 0 && i % 2 === 0) { rowTop += rowH + gap; along = 0; rowH = 0; }
    out.push({ x: edge + dir * (along + s / 2), y: rowTop + s / 2 + (i % 2 ? 9 : 0) });
    along += s + gap; rowH = Math.max(rowH, s);
  });
  return out;
}

export function AddFan({ open, anchor, items, onClose }: { open: boolean; anchor: DOMRect | null; items: FanItem[]; onClose: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!open) { setShown(false); return; }
    const id = requestAnimationFrame(() => setShown(true));
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    first.current?.focus({ preventScroll: true });
    return () => { cancelAnimationFrame(id); window.removeEventListener("keydown", key); };
  }, [open, onClose]);
  if (!open || !anchor) return null;
  const rtl = document.documentElement.dir !== "ltr";
  const pos = spots(items.map((it) => SIZE[it.size]), anchor, rtl);
  const cx = anchor.left + anchor.width / 2, cy = anchor.top + anchor.height / 2;
  return (
    <div className="fan-layer" role="dialog" aria-modal="true" aria-label={t("إضافة")} data-shown={shown || undefined}>
      <button type="button" className="fan-dim" aria-label={t("إغلاق")} onClick={onClose} />
      {items.map((it, i) => {
        const s = SIZE[it.size];
        // ما يطلع برا الشاشة
        const x = Math.min(window.innerWidth - s / 2 - 8, Math.max(s / 2 + 8, pos[i].x));
        const y = Math.min(window.innerHeight - s / 2 - 8, Math.max(s / 2 + 8, pos[i].y));
        const style = { "--s": `${s}px`, "--c": it.color, "--fx": `${cx - x}px`, "--fy": `${cy - y}px`, left: x - s / 2, top: y - s / 2, transitionDelay: `${i * 45}ms` } as CSSProperties;
        return (
          <button key={it.key} ref={i === 0 ? first : undefined} type="button" className="fan-item press" data-size={it.size} style={style}
            onClick={() => { onClose(); it.run(); }}>
            <Icon name={it.icon} size={it.size === "big" ? 30 : 22} />
            <span>{t(it.label)}</span>
          </button>
        );
      })}
    </div>
  );
}
