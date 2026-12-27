"use client";

// «ملخص الرحلة»: قصة متحركة بأرقام الرحلة أو المناسبة، وآخرها بطاقة صورة تنشارك (واتساب، سناب، الاستوري).

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { EventBundle } from "@/types/budget";
import { CATEGORY_ICONS } from "@/types/budget";
import { buildRecap, type Recap } from "@/lib/recap";
import { formatMoney } from "@/lib/format";
import { safeFileName, shareFile } from "@/lib/native";
import { pushBack } from "@/lib/backStack";
import { t } from "@/lib/i18n";
import { Mascot } from "../art/Mascot";
import { celebrate, haptic, reducedMotion, useCountUp } from "../motion";

const SLIDE_MS = 4200;

function Count({ value, currency }: { value: number; currency: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => setShown(value), [value]);
  const [v] = useCountUp(shown, 1100);
  return <>{formatMoney(v, currency)}</>;
}

type Slide = { key: string; node: ReactNode };

function slidesFor(r: Recap): Slide[] {
  const money = (n: number) => <Count value={n} currency={r.currency} />;
  const out: Slide[] = [
    {
      key: "hello",
      node: (
        <>
          <div className="intro-party"><Mascot mood="hello" size={150} /></div>
          <p className="intro-body text-lg text-white/80">{t("ملخص")}</p>
          <h2 className="intro-title font-display text-4xl font-bold">{r.name}</h2>
          <p className="intro-body text-white/80">
            {[r.days ? t("{n} أيام", { n: r.days }) : null, t("{n} أشخاص", { n: r.people }), t("{n} مصروف", { n: r.items })].filter(Boolean).join(" · ")}
          </p>
        </>
      ),
    },
    {
      key: "total",
      node: (
        <>
          <p className="intro-body text-lg text-white/80">{t("صرفتوا مع بعض")}</p>
          <p className="intro-title num font-display text-5xl font-bold">{money(r.total)}</p>
          {r.perDay > 0 && <p className="intro-body text-white/80">{t("يعني {v} في اليوم", { v: formatMoney(r.perDay, r.currency) })}</p>}
          {r.budgetUsed != null && (
            <div className="intro-body mx-auto mt-2 w-56">
              <div className="h-3 overflow-hidden rounded-full bg-white/15">
                <div className="intro-grow h-full rounded-full" style={{ width: `${Math.min(100, r.budgetUsed)}%`, background: r.budgetUsed > 100 ? "var(--color-over-600)" : "var(--color-save-600)", transformOrigin: "right" }} />
              </div>
              <p className="mt-2 text-sm text-white/70">{r.budgetUsed > 100 ? t("تجاوزتوا الميزانية بـ {p}٪", { p: r.budgetUsed - 100 }) : t("استخدمتوا {p}٪ من الميزانية", { p: r.budgetUsed })}</p>
            </div>
          )}
        </>
      ),
    },
  ];
  if (r.top)
    out.push({
      key: "top",
      node: (
        <>
          <p className="intro-body text-lg text-white/80">{t("أكثر شي صرفتوا عليه")}</p>
          <div className="intro-party text-8xl" aria-hidden>{CATEGORY_ICONS[r.top.key]}</div>
          <h2 className="intro-title font-display text-3xl font-bold">{t(r.top.name)}</h2>
          <p className="intro-body num text-white/80">{t("{p}٪ من المصروف · {v}", { p: r.top.percent, v: formatMoney(r.top.amount, r.currency) })}</p>
        </>
      ),
    });
  if (r.biggest)
    out.push({
      key: "big",
      node: (
        <>
          <p className="intro-body text-lg text-white/80">{t("أغلى بند")}</p>
          <h2 className="intro-title font-display text-3xl font-bold">{r.biggest.title}</h2>
          <p className="intro-title num font-display text-4xl font-bold text-[var(--color-saffron-500)]">{money(r.biggest.amount)}</p>
        </>
      ),
    });
  if (r.payer && r.people > 1)
    out.push({
      key: "payer",
      node: (
        <>
          <p className="intro-body text-lg text-white/80">{t("ممول الرحلة")}</p>
          <div className="intro-party text-7xl" aria-hidden>👑</div>
          <h2 className="intro-title font-display text-3xl font-bold">{r.payer.name}</h2>
          <p className="intro-body num text-white/80">{t("دفع {v}", { v: formatMoney(r.payer.amount, r.currency) })}</p>
        </>
      ),
    });
  if (r.naiveTransfers > r.transfers && r.transfers > 0)
    out.push({
      key: "settle",
      node: (
        <>
          <p className="intro-body text-lg text-white/80">{t("التسوية")}</p>
          <p className="intro-title num font-display text-6xl font-bold">
            <span className="text-white/40 line-through">{r.naiveTransfers}</span> <span aria-hidden>←</span> {r.transfers}
          </p>
          <p className="intro-body text-white/80">{t("حسبة وفّرت عليكم {n} تحويلات", { n: r.naiveTransfers - r.transfers })}</p>
        </>
      ),
    });
  return out;
}

/** بطاقة صورة 1080×1350 للمشاركة */
async function recapImage(r: Recap): Promise<Blob | null> {
  const W = 1080, H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (!g) return null;
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#2a6db5");
  bg.addColorStop(0.55, "#112e52");
  bg.addColorStop(1, "#0a1a30");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.direction = "rtl";
  g.textAlign = "center";
  g.fillStyle = "#fff";
  const line = (txt: string, y: number, size: number, weight = 700, color = "#fff") => {
    g.font = `${weight} ${size}px ${font}`;
    g.fillStyle = color;
    g.fillText(txt, W / 2, y, W - 120);
  };
  line(t("ملخص"), 170, 44, 500, "rgba(255,255,255,0.75)");
  line(r.name, 260, 84);
  line([r.days ? t("{n} أيام", { n: r.days }) : null, t("{n} أشخاص", { n: r.people })].filter(Boolean).join(" · "), 340, 40, 500, "rgba(255,255,255,0.75)");
  line(t("صرفتوا مع بعض"), 500, 42, 500, "rgba(255,255,255,0.75)");
  line(formatMoney(r.total, r.currency), 610, 110);
  const rows: [string, string][] = [];
  if (r.perDay > 0) rows.push([t("في اليوم"), formatMoney(r.perDay, r.currency)]);
  if (r.top) rows.push([t("أكثر شي"), `${CATEGORY_ICONS[r.top.key]} ${t(r.top.name)}`]);
  if (r.payer && r.people > 1) rows.push([t("ممول الرحلة"), `👑 ${r.payer.name}`]);
  if (r.transfers > 0) rows.push([t("تحويلات التسوية"), String(r.transfers)]);
  rows.slice(0, 4).forEach(([k, v], i) => {
    const y = 760 + i * 120;
    g.fillStyle = "rgba(255,255,255,0.1)";
    g.beginPath();
    g.roundRect(90, y - 70, W - 180, 100, 28);
    g.fill();
    g.textAlign = "right";
    g.font = `500 38px ${font}`;
    g.fillStyle = "rgba(255,255,255,0.75)";
    g.fillText(k, W - 130, y);
    g.textAlign = "left";
    g.font = `700 42px ${font}`;
    g.fillStyle = "#fff";
    g.fillText(v, 130, y, 520);
    g.textAlign = "center";
  });
  line(t("حسبة · قسّم بالعدل"), H - 80, 36, 600, "rgba(255,255,255,0.6)");
  return new Promise((res) => c.toBlob((b) => res(b), "image/png"));
}

export function RecapStory({ bundle, onClose }: { bundle: EventBundle; onClose: () => void }) {
  const recap = useMemo(() => buildRecap(bundle), [bundle]);
  const slides = useMemo(() => (recap ? slidesFor(recap) : []), [recap]);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [sharing, setSharing] = useState(false);
  const startX = useRef<number | null>(null);
  const total = slides.length + 1; // + بطاقة المشاركة
  const last = i === total - 1;

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const release = pushBack(() => closeRef.current());
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      release();
    };
  }, []);

  const go = useCallback((d: number) => {
    setI((x) => Math.max(0, Math.min(total - 1, x + d)));
    haptic("tap");
  }, [total]);

  useEffect(() => {
    if (paused || last || reducedMotion()) return;
    const tm = window.setTimeout(() => setI((x) => Math.min(x + 1, total - 1)), SLIDE_MS);
    return () => window.clearTimeout(tm);
  }, [paused, last, i, total]);

  useEffect(() => {
    if (last) {
      const tm = window.setTimeout(() => celebrate(), 300);
      return () => window.clearTimeout(tm);
    }
  }, [last]);

  if (!recap || typeof document === "undefined") return null;

  const share = async () => {
    setSharing(true);
    try {
      const blob = await recapImage(recap);
      if (!blob) return;
      const name = safeFileName(`${t("ملخص")} ${recap.name}`) + ".png";
      if (await shareFile(blob, name)) return;
      const file = new File([blob], name, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name }).catch(() => {});
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } finally {
      setSharing(false);
    }
  };

  const rtl = document.dir === "rtl";
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("ملخص الرحلة")}
      className="intro hero-bg fixed inset-0 z-[900] flex flex-col text-white"
      onPointerDown={(e) => {
        startX.current = e.clientX;
        setPaused(true);
      }}
      onPointerUp={(e) => {
        setPaused(false);
        const sx = startX.current;
        startX.current = null;
        if (sx == null || (e.target as Element).closest("button")) return;
        const dx = e.clientX - sx;
        if (Math.abs(dx) > 40) return go((dx > 0) === rtl ? 1 : -1);
        const third = window.innerWidth / 3;
        go((rtl ? e.clientX > window.innerWidth - third : e.clientX < third) ? -1 : 1);
      }}
      onPointerCancel={() => setPaused(false)}
    >
      <div className="intro-glow" aria-hidden />
      <div className="safe-top flex items-center gap-1.5 px-4 pt-3">
        {Array.from({ length: total }, (_, k) => (
          <span key={k} className="h-1 flex-1 overflow-hidden rounded-full bg-white/20">
            <span
              className={k < i ? "block h-full w-full bg-white" : k === i ? "intro-bar block h-full bg-white" : "block h-full w-0"}
              style={k === i ? { animationDuration: `${SLIDE_MS}ms`, animationPlayState: paused || last ? "paused" : "running", width: last ? "100%" : undefined } : undefined}
            />
          </span>
        ))}
      </div>
      <div className="flex justify-end px-3 pt-2">
        <button type="button" onClick={onClose} aria-label={t("إغلاق")} className="press grid size-11 place-items-center rounded-full text-2xl text-white/80">
          ×
        </button>
      </div>
      <div key={i} className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
        {last ? (
          <>
            <div className="intro-party"><Mascot mood="party" size={150} /></div>
            <h2 className="intro-title font-display text-3xl font-bold">{t("رحلة موفقة!")}</h2>
            <p className="intro-body max-w-xs text-white/80">{t("شاركوا الملخص كصورة في القروب أو الاستوري")}</p>
          </>
        ) : (
          slides[i].node
        )}
      </div>
      <div className="safe-bottom px-6 pb-8">
        {last ? (
          <div className="space-y-3">
            <button type="button" disabled={sharing} onClick={() => void share()} className="intro-cta press w-full rounded-2xl bg-white py-4 text-lg font-bold text-[#112e52] disabled:opacity-60">
              {sharing ? t("لحظة…") : t("شارك الصورة")}
            </button>
            <button type="button" onClick={() => setI(0)} className="press w-full py-2 text-sm font-semibold text-white/70">
              {t("شوفها من البداية")}
            </button>
          </div>
        ) : (
          <p className="text-center text-xs text-white/50">{t("اضغط للتالي · اسحب للتنقل")}</p>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** زر يفتح الملخص، يظهر لو فيه مصروف فعلي */
export function RecapButton({ bundle }: { bundle: EventBundle }) {
  const [open, setOpen] = useState(false);
  const has = useMemo(() => !!buildRecap(bundle), [bundle]);
  if (!has) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="hero-bg press flex w-full items-center gap-3 rounded-[20px] px-4 py-3.5 text-start text-white">
        <span className="text-2xl" aria-hidden>🎬</span>
        <span className="min-w-0 flex-1">
          <b className="block text-sm">{t("ملخص الرحلة المتحرك")}</b>
          <span className="block text-xs text-teal-100">{t("أرقامكم في قصة قصيرة، وصورة تشاركونها")}</span>
        </span>
      </button>
      {open && <RecapStory bundle={bundle} onClose={() => setOpen(false)} />}
    </>
  );
}
