"use client";

// «رفيق حِسبة»: رأس الحصالة الصغير، شخصية حسبة الرسمية. أعين تتابع المؤشر، رمش طبيعي، وميلان خفيف عند اللمس.
// حالته من بيانات التطبيق نفسها (lib/companion): لا ذكاء اصطناعي ولا طلبات شبكة ولا تنبيهات مخترعة.
// كله SVG وCSS. الحركة تتوقف مع «تقليل الحركة» أو من إعداداته، ويقدر المستخدم يخفيه.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { COMPANION_PREFS_EVENT, readCompanionPrefs, writeCompanionPrefs, type CompanionMood, type CompanionPrefs } from "@/lib/companion";
import { Icon, IconChip, type IconName } from "../Icon";
import { Sheet, cx } from "../ui";
import { reducedMotion } from "../motion";

export function useCompanionPrefs(): [CompanionPrefs, (p: CompanionPrefs) => void] {
  const [prefs, setPrefs] = useState<CompanionPrefs>(() => (typeof window === "undefined" ? { hidden: false, still: false } : readCompanionPrefs()));
  useEffect(() => {
    const on = () => setPrefs(readCompanionPrefs());
    window.addEventListener(COMPANION_PREFS_EVENT, on);
    return () => window.removeEventListener(COMPANION_PREFS_EVENT, on);
  }, []);
  return [prefs, (p) => { setPrefs(p); writeCompanionPrefs(p); }];
}

/** الرأس وحده: يُرسم في الرأس ولوحة المساعدة بنفس الشكل والألوان في كل المظاهر */
export function CompanionFace({ mood, still, size = 40, look = { x: 0, y: 0 }, blink = false, tilt = false }: { mood: CompanionMood; still: boolean; size?: number; look?: { x: number; y: number }; blink?: boolean; tilt?: boolean }) {
  const eyeY = mood === "think" ? -2 : 0;
  const lx = look.x, ly = look.y + eyeY;
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden className={cx("buddy", `buddy-${mood}`, still && "is-still", tilt && "is-tilt")}>
      <g className="buddy-head">
        {/* الغطاء وفتحة العملات */}
        <rect x="14" y="6" width="36" height="9" rx="4.5" className="buddy-lid" />
        <rect x="25" y="9" width="14" height="2.6" rx="1.3" fill="rgb(0 0 0 / 0.35)" />
        {/* الرأس */}
        <rect x="8" y="12" width="48" height="46" rx="18" className="buddy-skin" />
        <rect x="13" y="17" width="10" height="20" rx="5" fill="rgb(255 255 255 / 0.16)" />
        {/* الحاجبان في التنبيه اللطيف */}
        {mood === "nudge" && <path d="M20 26 l8 2 M44 26 l-8 2" stroke="#10202a" strokeWidth="2.2" strokeLinecap="round" />}
        <g className={cx("buddy-eyes", blink && "is-blink")}>
          <ellipse cx="25" cy="34" rx={mood === "attention" ? 5 : 4.4} ry={mood === "attention" ? 6.4 : 5.6} fill="#fff" />
          <ellipse cx="39" cy="34" rx={mood === "attention" ? 5 : 4.4} ry={mood === "attention" ? 6.4 : 5.6} fill="#fff" />
          <circle cx={25.5 + lx} cy={35 + ly} r="2.5" fill="#10202a" />
          <circle cx={39.5 + lx} cy={35 + ly} r="2.5" fill="#10202a" />
          <circle cx={26.5 + lx} cy={33.6 + ly} r="0.9" fill="#fff" />
          <circle cx={40.5 + lx} cy={33.6 + ly} r="0.9" fill="#fff" />
        </g>
        <circle cx="18" cy="43" r="3.4" fill="#ff9a8a" opacity=".45" />
        <circle cx="46" cy="43" r="3.4" fill="#ff9a8a" opacity=".45" />
        {mood === "success" ? (
          <path d="M26 44 q6 8 12 0 z" fill="#10202a" />
        ) : mood === "think" || mood === "nudge" ? (
          <path d="M28 46 h8" stroke="#10202a" strokeWidth="2.2" strokeLinecap="round" />
        ) : mood === "attention" ? (
          <ellipse cx="32" cy="46" rx="2.6" ry="2.2" fill="#10202a" />
        ) : (
          <path d="M27 44.5 q5 5 10 0" stroke="#10202a" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        )}
      </g>
      {mood === "success" && (
        <g className="buddy-spark">
          <path d="M6 14 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2z" className="buddy-lid" />
          <circle cx="58" cy="12" r="2.6" fill="#f0a08e" />
        </g>
      )}
      {mood === "think" && (
        <g className="buddy-dots" fill="currentColor">
          <circle cx="52" cy="10" r="2" /><circle cx="57" cy="5" r="2.6" />
        </g>
      )}
    </svg>
  );
}

export interface CompanionAction { key: string; label: string; icon: IconName; run: () => void }

/** الزر في رأس الصفحة، ولوحة المساعدة الصغيرة عند الضغط */
export function Companion({ mood, line, actions, prefs, setPrefs }: {
  mood: CompanionMood;
  /** جملة واحدة من البيانات الحقيقية تظهر في اللوحة */
  line: ReactNode;
  actions: CompanionAction[];
  prefs: CompanionPrefs;
  setPrefs: (p: CompanionPrefs) => void;
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [blink, setBlink] = useState(false);
  const [tilt, setTilt] = useState(false);
  const still = prefs.still || (typeof window !== "undefined" && reducedMotion());

  // الأعين تتابع المؤشر (الفأرة فقط)، مرة لكل إطار على الأكثر
  useEffect(() => {
    if (still || typeof window === "undefined" || !window.matchMedia?.("(pointer: fine)").matches) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const apply = () => {
      frame = 0;
      const el = btn.current;
      if (!el || !last) return;
      const r = el.getBoundingClientRect();
      const dx = last.clientX - (r.left + r.width / 2), dy = last.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 240) * 1.8;
      setLook({ x: (dx / d) * k, y: (dy / d) * k });
    };
    const on = (e: PointerEvent) => { last = e; if (!frame) frame = requestAnimationFrame(apply); };
    window.addEventListener("pointermove", on, { passive: true });
    return () => { window.removeEventListener("pointermove", on); if (frame) cancelAnimationFrame(frame); };
  }, [still]);

  // رمش طبيعي كل 3 إلى 7 ثوانٍ، ويتوقف إذا كانت الصفحة مخفية
  useEffect(() => {
    if (still) return;
    let t: ReturnType<typeof setTimeout>;
    const next = () => {
      t = setTimeout(() => {
        if (document.visibilityState === "visible") {
          setBlink(true);
          setTimeout(() => setBlink(false), 140);
        }
        next();
      }, 3000 + Math.random() * 4000);
    };
    next();
    return () => clearTimeout(t);
  }, [still]);

  if (prefs.hidden) return null;
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label="رفيق حِسبة"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        onPointerEnter={() => !still && setTilt(true)}
        onPointerLeave={() => setTilt(false)}
        onPointerDown={() => { if (!still) { setTilt(true); setTimeout(() => setTilt(false), 420); } }}
        className="buddy-btn press"
        data-mood={mood}
      >
        <CompanionFace key={mood} mood={mood} still={still} look={look} blink={blink} tilt={tilt} />
        {(mood === "attention" || mood === "nudge") && <span aria-hidden className="buddy-badge" />}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="رفيق حِسبة">
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="buddy-hero"><CompanionFace mood={mood} still={still} size={64} /></span>
            <p className="min-w-0 flex-1 text-sm font-semibold text-ink-900">{line}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {actions.map((a) => (
              <button key={a.key} type="button" onClick={() => { setOpen(false); a.run(); }} className="buddy-action press">
                <IconChip name={a.icon} size={18} className="sm" />
                <span>{a.label}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sand-200 pt-3 text-sm">
            <label className="flex min-h-11 items-center gap-2 font-semibold text-ink-700">
              <input type="checkbox" className="size-5 accent-[var(--gold)]" checked={!prefs.still} onChange={(e) => setPrefs({ ...prefs, still: !e.target.checked })} />
              حركة الرفيق
            </label>
            <button type="button" onClick={() => { setOpen(false); setPrefs({ ...prefs, hidden: true }); }} className="press inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 font-semibold text-ink-700">
              <Icon name="eye" size={16} /> إخفاء الرفيق
            </button>
          </div>
          <p className="text-xs text-ink-700">ترجّعه من «حسابي» في أي وقت.</p>
        </div>
      </Sheet>
    </>
  );
}

/** سطر في «حسابي» يرجّع الرفيق أو يخفيه، ويوقف حركته */
export function CompanionSetting({ className }: { className?: string }) {
  const [prefs, setPrefs] = useCompanionPrefs();
  return (
    <div className={cx("flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm font-semibold", className)}>
      <span className="grid size-9 shrink-0 place-items-center"><CompanionFace mood="calm" still size={30} /></span>
      <span className="grow">رفيق حِسبة</span>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-[var(--gold)]" checked={!prefs.hidden} onChange={(e) => setPrefs({ ...prefs, hidden: !e.target.checked })} /> ظاهر</label>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-[var(--gold)]" checked={!prefs.still} onChange={(e) => setPrefs({ ...prefs, still: !e.target.checked })} /> يتحرك</label>
    </div>
  );
}
