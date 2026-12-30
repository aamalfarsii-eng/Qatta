"use client";

// «حصّوله»: حصّالة صغيرة بعيون، شخصية حسبة. تتحرك حسب الموقف:
// wait: عملات تنزل فيها وهي تنتظر (التحميل)، hello: تلوّح (الشاشات الفارغة)،
// party: تقفز فرحانة (اكتمال التسوية)، think: تفكر (الحاسبة والقراءة).
// الألوان من الثيم، والحركة تتوقف مع «تقليل الحركة».

import { useEffect, useState } from "react";
import { cx } from "../ui";

export type MascotMood = "wait" | "hello" | "party" | "think";

/** level من 0 إلى 1: كم فيه ذهب (ما بقي من الدخل) */
export function Mascot({ mood = "hello", size = 140, className, level }: { mood?: MascotMood; size?: number; className?: string; level?: number }) {
  const id = `m${mood}`;
  return (
    <svg viewBox="0 0 160 160" width={size} height={size} className={cx("mascot", `mascot-${mood}`, className)} aria-hidden>
      <defs>
        <linearGradient id={`${id}-b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="color-mix(in srgb, var(--color-teal-600) 70%, #fff)" />
          <stop offset="1" stopColor="var(--color-teal-800)" />
        </linearGradient>
      </defs>
      <ellipse className="m-shadow" cx="80" cy="149" rx="36" ry="5" fill="rgb(var(--shade-rgb) / 0.18)" />
      {mood === "wait" && (
        <g className="m-coins">
          {[0, 1, 2].map((i) => (
            <g key={i} className={`m-coin m-coin-${i}`}>
              <circle cx="80" cy="14" r="8" fill="var(--color-saffron-500)" />
              <circle cx="80" cy="14" r="5" fill="none" stroke="rgb(255 255 255 / 0.55)" strokeWidth="1.5" />
            </g>
          ))}
        </g>
      )}
      <g className="m-body">
        {/* الذراعان */}
        <path className="m-arm m-arm-l" d="M38 100 q-16 4 -18 -12" stroke="var(--color-teal-800)" strokeWidth="7" strokeLinecap="round" fill="none" />
        <path className="m-arm m-arm-r" d="M122 100 q16 4 18 -12" stroke="var(--color-teal-800)" strokeWidth="7" strokeLinecap="round" fill="none" />
        {/* الجسم والغطاء وفتحة العملات */}
        <rect x="36" y="50" width="88" height="92" rx="32" fill={`url(#${id}-b)`} stroke="rgb(255 255 255 / 0.55)" strokeWidth="2" />
        {level != null && level > 0 && (
          <>
            <clipPath id="m-jar"><rect x="38" y="52" width="84" height="88" rx="30" /></clipPath>
            <g clipPath="url(#m-jar)">
              <g style={{ transform: `translateY(${Math.round((1 - level) * 78)}px)`, transition: "transform 0.8s" }}>
                <path className="m-gold" d="M-20 62q12-7 25 0t25 0 25 0 25 0 25 0 25 0 25 0v90H-20z" fill="#e8a93c" />
              </g>
            </g>
          </>
        )}
        <rect x="44" y="58" width="22" height="40" rx="11" fill="rgb(255 255 255 / 0.14)" />
        <rect x="48" y="42" width="64" height="15" rx="7.5" fill="var(--color-saffron-500)" />
        <rect x="66" y="47" width="28" height="4" rx="2" fill="rgb(0 0 0 / 0.35)" />
        {/* الوجه */}
        <g className="m-eyes">
          <ellipse cx="64" cy="90" rx="7" ry="9" fill="#fff" />
          <ellipse cx="96" cy="90" rx="7" ry="9" fill="#fff" />
          <circle className="m-pupil" cx="65" cy="92" r="4" fill="#10202a" />
          <circle className="m-pupil" cx="97" cy="92" r="4" fill="#10202a" />
          <circle cx="66.5" cy="90" r="1.3" fill="#fff" />
          <circle cx="98.5" cy="90" r="1.3" fill="#fff" />
        </g>
        <circle cx="54" cy="106" r="6" fill="#ff9a8a" opacity=".45" />
        <circle cx="106" cy="106" r="6" fill="#ff9a8a" opacity=".45" />
        {mood === "party" ? (
          <path d="M70 106 q10 14 20 0 z" fill="#10202a" />
        ) : mood === "think" ? (
          <path d="M74 110 h12" stroke="#10202a" strokeWidth="3" strokeLinecap="round" />
        ) : (
          <path d="M71 107 q9 8 18 0" stroke="#10202a" strokeWidth="3" strokeLinecap="round" fill="none" />
        )}
        {/* عملة على البطن */}
        <circle cx="80" cy="128" r="7" fill="var(--color-saffron-500)" opacity=".9" />
        <path d="M77 128 h6 M80 125 v6" stroke="rgb(255 255 255 / 0.8)" strokeWidth="1.6" strokeLinecap="round" />
      </g>
      {mood === "think" && (
        <g className="m-dots" fill="var(--color-teal-600)">
          <circle cx="128" cy="44" r="4" />
          <circle cx="140" cy="30" r="5.5" />
          <circle cx="150" cy="14" r="7" />
        </g>
      )}
      {mood === "party" && (
        <g className="m-sparks">
          <path d="M22 40 l4 -10 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4z" fill="var(--color-saffron-500)" />
          <path d="M134 30 l3 -7 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3z" fill="var(--color-teal-600)" />
          <circle cx="140" cy="70" r="4" fill="#f0a08e" />
          <circle cx="18" cy="76" r="3" fill="var(--color-teal-600)" />
        </g>
      )}
    </svg>
  );
}

const WAIT_LINES = ["نجمع الأرقام…", "نرتّب الحسابات…", "نعدّ الهللات…", "لحظة ونكون جاهزين…"];

/** شاشة انتظار: الشخصية والعملات تنزل، وسطر يتبدل كل لحظة */
export function MascotLoader({ label, compact = false }: { label?: string; compact?: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (label) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % WAIT_LINES.length), 1400);
    return () => window.clearInterval(t);
  }, [label]);
  return (
    <div role="status" aria-live="polite" className={cx("flex flex-col items-center justify-center text-center", compact ? "py-6" : "min-h-[60dvh] py-10")}>
      <Mascot mood="wait" size={compact ? 96 : 132} />
      <p key={label ?? i} className="settle mt-2 text-sm font-semibold text-ink-700">{label ?? WAIT_LINES[i]}</p>
    </div>
  );
}
