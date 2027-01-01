"use client";
// زر + في الصفحات الرئيسية: يفتح مروحة اختصارات بمقاسات مختلفة، بالشكل الزجاجي.
// المصروف أكبر زر لأنه الأكثر استخدام. الضغط برا أو على + أو Esc يسكّرها.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon, type IconName } from "../Icon";
import { t } from "@/lib/i18n";

export interface FanItem { key: string; label: string; icon: IconName; size: "big" | "mid" | "small"; color: string; run: () => void }

const SIZE = { big: 104, mid: 86, small: 76 } as const;

/** مكان كل زر حول الزر الأصلي. تحت الشاشة: قوس فوقه. فوق (قائمة الكمبيوتر): قوس ينزل لجهة المحتوى */
function spots(n: number, anchor: DOMRect, rtl: boolean) {
  const low = anchor.top > window.innerHeight / 2;
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0.5 : i / (n - 1);
    // تحت: من اليمين لليسار فوق الزر. فوق: من جهة المحتوى لتحت
    const deg = low ? (rtl ? 25 + f * 130 : 155 - f * 130) : rtl ? 180 + f * 80 : 360 - f * 80;
    const r = low ? 138 : 150;
    const a = (deg * Math.PI) / 180;
    out.push({ x: Math.cos(a) * r, y: -Math.sin(a) * r });
  }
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
  const pos = spots(items.length, anchor, rtl);
  const cx = anchor.left + anchor.width / 2, cy = anchor.top + anchor.height / 2;
  return (
    <div className="fan-layer" role="dialog" aria-modal="true" aria-label={t("إضافة")} data-shown={shown || undefined}>
      <button type="button" className="fan-dim" aria-label={t("إغلاق")} onClick={onClose} />
      {items.map((it, i) => {
        const s = SIZE[it.size];
        // ما يطلع برا الشاشة
        const x = Math.min(window.innerWidth - s / 2 - 8, Math.max(s / 2 + 8, cx + pos[i].x));
        const y = Math.min(window.innerHeight - s / 2 - 8, Math.max(s / 2 + 8, cy + pos[i].y));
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
