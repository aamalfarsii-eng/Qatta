"use client";

// جولة الافتتاح: أول ما يفتح التطبيق، خمس لقطات متحركة تحكي حسبة قبل ما يبدأ.
// تمشي لحالها مثل القصص، والضغط يمين/يسار أو السحب ينقل، و«تخطي» يقفلها.
// تنفتح مرة وحدة في التطبيق، ومن «حسابي ← جولة في حسبة» في أي وقت.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Mascot } from "../art/Mascot";
import { celebrate, haptic, reducedMotion } from "../motion";
import { isNative } from "@/lib/native";
import { t } from "@/lib/i18n";

export const INTRO_KEY = "hasba.introSeen";
export const INTRO_EVENT = "hasba:intro";
const SLIDE_MS = 4800;

type Slide = { title: string; body: string; art: () => ReactNode };

const SLIDES: Slide[] = [
  { title: "حسبة", body: "حسبة الرحلة والقطة والمشروع والبيت… في جيبك", art: () => <BrandArt /> },
  { title: "القطة بالعدل", body: "سجّل الفاتورة، وحسبة تقسمها على الكل حسب حصة كل واحد", art: () => <SplitArt /> },
  { title: "أقل تحويلات", body: "بدل ما يحوّل الكل للكل، حسبة تختصرها لأقل عدد", art: () => <SettleArt /> },
  { title: "مشاريعك تحت السيطرة", body: "مراحل ومهام ودفعات المقاول، ونسبة الإنجاز قدامك أول بأول", art: () => <ProjectArt /> },
  { title: "ميزانيتك تحت عينك", body: "المخطط مقابل الفعلي، وتنبيه قبل ما تتجاوز، وقفل بالبصمة", art: () => <BudgetArt /> },
  { title: "يلا نبدأ", body: "أول حدث ياخذ أقل من دقيقة", art: () => <PartyArt /> },
];

export function IntroTour() {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const startX = useRef<number | null>(null);
  const held = useRef(0);

  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(INTRO_KEY) === "1";
    } catch {
      /* التخزين ممنوع: ما نعرضها كل مرة */
    }
    if (isNative() && !seen) setOpen(true);
    const show = () => {
      setI(0);
      setOpen(true);
    };
    window.addEventListener(INTRO_EVENT, show);
    return () => window.removeEventListener(INTRO_EVENT, show);
  }, []);

  const close = useCallback(() => {
    try {
      localStorage.setItem(INTRO_KEY, "1");
    } catch {
      /* لا شيء */
    }
    setOpen(false);
  }, []);

  const go = useCallback(
    (d: number) => {
      setI((x) => {
        const n = x + d;
        if (n >= SLIDES.length) {
          close();
          return x;
        }
        return Math.max(0, n);
      });
      haptic("tap");
    },
    [close],
  );

  // تتقدم لحالها، ما عدا آخر لقطة تنتظر «يلا نبدأ»
  useEffect(() => {
    if (!open || paused || i >= SLIDES.length - 1 || reducedMotion()) return;
    const tm = window.setTimeout(() => setI((x) => Math.min(x + 1, SLIDES.length - 1)), SLIDE_MS);
    return () => window.clearTimeout(tm);
  }, [open, paused, i]);

  useEffect(() => {
    if (open && i === SLIDES.length - 1) {
      const tm = window.setTimeout(() => celebrate(window.innerWidth / 2, window.innerHeight * 0.38), 450);
      return () => window.clearTimeout(tm);
    }
  }, [open, i]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") go(document.dir === "rtl" ? 1 : -1);
      if (e.key === "ArrowRight") go(document.dir === "rtl" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close, go]);

  if (!open) return null;
  const s = SLIDES[i];
  const last = i === SLIDES.length - 1;
  const rtl = typeof document !== "undefined" && document.dir === "rtl";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("جولة في حسبة")}
      className="intro hero-bg fixed inset-0 z-[900] flex flex-col text-white"
      onPointerDown={(e) => {
        startX.current = e.clientX;
        held.current = Date.now();
        setPaused(true);
      }}
      onPointerUp={(e) => {
        setPaused(false);
        const sx = startX.current;
        startX.current = null;
        if (sx == null || (e.target as Element).closest("button")) return;
        const dx = e.clientX - sx;
        // سحب: في العربي السحب لليمين = التالي
        if (Math.abs(dx) > 40) return go((dx > 0) === rtl ? 1 : -1);
        // ضغطة طويلة = إيقاف مؤقت فقط
        if (Date.now() - held.current > 350) return;
        const third = window.innerWidth / 3;
        const nearStart = rtl ? e.clientX > window.innerWidth - third : e.clientX < third;
        go(nearStart ? -1 : 1);
      }}
      onPointerCancel={() => setPaused(false)}
    >
      <div className="intro-glow" aria-hidden />
      <div className="safe-top flex items-center gap-1.5 px-4 pt-3">
        {SLIDES.map((_, k) => (
          <span key={k} className="h-1 flex-1 overflow-hidden rounded-full bg-white/20">
            <span
              className={k < i ? "block h-full w-full bg-white" : k === i ? "intro-bar block h-full bg-white" : "block h-full w-0"}
              style={k === i ? { animationDuration: `${SLIDE_MS}ms`, animationPlayState: paused || last ? "paused" : "running", width: last ? "100%" : undefined } : undefined}
            />
          </span>
        ))}
      </div>
      <div className="flex justify-end px-3 pt-2">
        {!last && (
          <button type="button" onClick={close} className="press min-h-11 rounded-full px-4 text-sm font-semibold text-white/80">
            {t("تخطي")}
          </button>
        )}
      </div>

      <div key={i} className="flex min-h-0 flex-1 flex-col items-center justify-center gap-8 px-8 text-center">
        <div className="intro-art grid h-64 w-full max-w-xs place-items-center">{s.art()}</div>
        <div className="space-y-2">
          <h2 className="intro-title font-display text-3xl font-bold">{t(s.title)}</h2>
          <p className="intro-body mx-auto max-w-xs text-base leading-7 text-white/80">{t(s.body)}</p>
        </div>
      </div>

      <div className="safe-bottom px-6 pb-8">
        {last ? (
          <button type="button" onClick={close} className="intro-cta press w-full rounded-2xl bg-white py-4 text-lg font-bold text-[#112e52]">
            {t("يلا نبدأ")}
          </button>
        ) : (
          <p className="text-center text-xs text-white/50">{t("اضغط للتالي · اسحب للتنقل")}</p>
        )}
      </div>
    </div>
  );
}

/* ---------------- اللقطات ---------------- */

function BrandArt() {
  return (
    <div className="relative grid place-items-center">
      <span className="intro-ring" style={{ animationDelay: "0ms" }} />
      <span className="intro-ring" style={{ animationDelay: "600ms" }} />
      <span className="intro-ring" style={{ animationDelay: "1200ms" }} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-512.png?v=7" alt="" width={132} height={132} className="intro-logo relative rounded-[32px] shadow-2xl" />
    </div>
  );
}

const PEOPLE = [
  { n: "أ", w: 1, x: 40 },
  { n: "س", w: 1, x: 120 },
  { n: "م", w: 2, x: 200 },
  { n: "ن", w: 1, x: 280 },
];

function SplitArt() {
  const total = 480;
  const sum = PEOPLE.reduce((a, p) => a + p.w, 0);
  return (
    <svg viewBox="0 0 320 250" className="w-full" aria-hidden>
      <g className="intro-receipt">
        <rect x="100" y="8" width="120" height="74" rx="14" fill="#fff" />
        <text x="160" y="36" textAnchor="middle" fontSize="13" fill="#5b6b80">{t("عشاء")}</text>
        <text x="160" y="64" textAnchor="middle" fontSize="24" fontWeight="700" fill="#112e52">480</text>
      </g>
      {PEOPLE.map((p, k) => (
        <g key={k}>
          {[0, 1, 2].map((c) => (
            <circle
              key={c}
              className="intro-coin"
              cx="160"
              cy="70"
              r="7"
              fill="var(--color-saffron-500)"
              style={{ ["--tx" as string]: `${p.x - 160}px`, ["--ty" as string]: "110px", animationDelay: `${700 + k * 160 + c * 90}ms` }}
            />
          ))}
          <g className="intro-person" style={{ animationDelay: `${300 + k * 120}ms` }}>
            <circle cx={p.x} cy="196" r="24" fill="rgb(255 255 255 / 0.16)" stroke="rgb(255 255 255 / 0.5)" />
            <text x={p.x} y="203" textAnchor="middle" fontSize="18" fontWeight="700" fill="#fff">{p.n}</text>
            {p.w > 1 && (
              <text x={p.x + 18} y="178" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--color-saffron-500)">×{p.w}</text>
            )}
          </g>
          <text className="intro-amount" x={p.x} y="242" textAnchor="middle" fontSize="15" fontWeight="700" fill="#fff" style={{ animationDelay: `${1500 + k * 160}ms` }}>
            {Math.round((total * p.w) / sum)}
          </text>
        </g>
      ))}
    </svg>
  );
}

const NODES = [
  [160, 30],
  [280, 120],
  [160, 210],
  [40, 120],
] as const;

function SettleArt() {
  const tangled: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
  return (
    <svg viewBox="0 0 320 250" className="w-full" aria-hidden>
      <defs>
        <marker id="intro-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="var(--color-saffron-500)" />
        </marker>
      </defs>
      {tangled.map(([a, b], k) => (
        <line key={k} className="intro-tangle" x1={NODES[a][0]} y1={NODES[a][1]} x2={NODES[b][0]} y2={NODES[b][1]} stroke="rgb(255 255 255 / 0.45)" strokeWidth="2" strokeDasharray="5 6" style={{ animationDelay: `${k * 90}ms` }} />
      ))}
      {[[3, 0], [2, 1]].map(([a, b], k) => (
        <path
          key={k}
          className="intro-clean"
          d={`M${NODES[a][0]} ${NODES[a][1]} Q160 120 ${NODES[b][0]} ${NODES[b][1]}`}
          pathLength={1}
          fill="none"
          stroke="var(--color-saffron-500)"
          strokeWidth="5"
          strokeLinecap="round"
          markerEnd="url(#intro-arrow)"
          style={{ animationDelay: `${1700 + k * 350}ms` }}
        />
      ))}
      {NODES.map(([x, y], k) => (
        <g key={k} className="intro-person" style={{ animationDelay: `${k * 100}ms` }}>
          <circle cx={x} cy={y} r="24" fill="#fff" />
          <text x={x} y={y + 7} textAnchor="middle" fontSize="18" fontWeight="700" fill="#112e52">{PEOPLE[k].n}</text>
        </g>
      ))}
      <g className="intro-badge" style={{ animationDelay: "2500ms" }}>
        <rect x="104" y="104" width="112" height="34" rx="17" fill="var(--color-save-600)" />
        <text x="160" y="127" textAnchor="middle" direction="ltr" unicodeBidi="bidi-override" fontSize="15" fontWeight="700" fill="#fff">6 → 2</text>
      </g>
    </svg>
  );
}

function BudgetArt() {
  const bars = [
    { plan: 150, real: 120, label: "طيران" },
    { plan: 120, real: 135, label: "فندق" },
    { plan: 90, real: 60, label: "مطاعم" },
  ];
  return (
    <svg viewBox="0 0 320 250" className="w-full" aria-hidden>
      {bars.map((b, k) => {
        const y = 40 + k * 58;
        const over = b.real > b.plan;
        return (
          <g key={k}>
            <text x="300" y={y - 8} textAnchor="start" direction="rtl" fontSize="12" fill="rgb(255 255 255 / 0.75)">{t(b.label)}</text>
            <rect x={300 - b.plan * 1.6} y={y} width={b.plan * 1.6} height="16" rx="8" fill="rgb(255 255 255 / 0.18)" />
            <rect
              className="intro-grow"
              x={300 - b.real * 1.6}
              y={y}
              width={b.real * 1.6}
              height="16"
              rx="8"
              fill={over ? "var(--color-over-600)" : "var(--color-save-600)"}
              style={{ transformOrigin: "300px 0", animationDelay: `${300 + k * 220}ms` }}
            />
          </g>
        );
      })}
      <g className="intro-toast" style={{ animationDelay: "1500ms" }}>
        <rect x="20" y="196" width="190" height="44" rx="14" fill="#fff" />
        <circle cx="44" cy="218" r="11" fill="var(--color-over-600)" />
        <text x="44" y="223" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">!</text>
        <text x="196" y="223" textAnchor="start" direction="rtl" fontSize="12.5" fontWeight="600" fill="#112e52">{t("الفندق تجاوز الميزانية")}</text>
      </g>
      <g className="intro-finger" style={{ animationDelay: "2300ms" }}>
        <circle cx="270" cy="218" r="26" fill="rgb(255 255 255 / 0.14)" stroke="rgb(255 255 255 / 0.6)" />
        {[8, 13, 18].map((r) => (
          <path key={r} d={`M${270 - r * 0.7} ${226} a${r} ${r} 0 1 1 ${r * 1.4} 0`} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        ))}
      </g>
    </svg>
  );
}

function ProjectArt() {
  const phases = [
    { label: "الأساسات", state: "done" },
    { label: "العظم", state: "active" },
    { label: "التشطيب", state: "next" },
  ];
  return (
    <svg viewBox="0 0 320 250" className="w-full" aria-hidden>
      <line x1="286" y1="52" x2="286" y2="172" stroke="rgb(255 255 255 / 0.25)" strokeWidth="3" />
      {phases.map((p, k) => {
        const y = 52 + k * 60;
        return (
          <g key={k} className="intro-person" style={{ animationDelay: `${200 + k * 260}ms` }}>
            <circle cx="286" cy={y} r="15" fill={p.state === "done" ? "var(--color-save-600)" : p.state === "active" ? "var(--color-saffron-500)" : "rgb(255 255 255 / 0.2)"} />
            {p.state === "done" && <path d={`M279 ${y} l5 5 l9 -10`} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
            <text x="260" y={y + 5} textAnchor="start" direction="rtl" fontSize="15" fontWeight="700" fill="#fff">{t(p.label)}</text>
          </g>
        );
      })}
      <circle cx="80" cy="112" r="52" fill="none" stroke="rgb(255 255 255 / 0.15)" strokeWidth="12" />
      <path className="intro-clean" d="M80 60 A52 52 0 1 1 44.5 150" pathLength={1} fill="none" stroke="var(--color-saffron-500)" strokeWidth="12" strokeLinecap="round" style={{ animationDuration: "1400ms", animationDelay: "500ms" }} />
      <text x="80" y="118" textAnchor="middle" direction="ltr" fontSize="26" fontWeight="800" fill="#fff">62%</text>
      <text x="80" y="140" textAnchor="middle" direction="rtl" fontSize="11" fill="rgb(255 255 255 / 0.75)">{t("الإنجاز")}</text>
      <g className="intro-toast" style={{ animationDelay: "1900ms" }}>
        <rect x="20" y="196" width="230" height="44" rx="14" fill="#fff" />
        <circle cx="44" cy="218" r="11" fill="var(--color-saffron-500)" />
        <text x="236" y="223" textAnchor="start" direction="rtl" fontSize="13" fontWeight="700" fill="#112e52">{t("دفعة المقاول بعد 5 أيام")}</text>
      </g>
    </svg>
  );
}

function PartyArt() {
  return (
    <div className="intro-party">
      <Mascot mood="party" size={190} />
    </div>
  );
}
