"use client";

import { createContext, useContext, useRef, type ReactNode, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import { remainLevel } from "@/lib/water";
import { cx } from "./ui";
import { Beacon } from "./visual/Beacon";
import { Moon } from "./visual/Moon";
import { Tank } from "./visual/Tank";

export const Chevron = ({ to }: { to: "start" | "end" }) => (
  <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={to === "start" ? "rtl:-scale-x-100" : "ltr:-scale-x-100"}>
    <path d="m14.5 6-6 6 6 6" />
  </svg>
);

export interface Stage { id: string; title: string; note: string; state: "done" | "active" | "next" }

export interface FocusCardProps {
  title: ReactNode;
  /** سطر صغير تحت العنوان: النوع والموعد، أو اختيار البيت */
  sub?: ReactNode;
  label: ReactNode;
  value: ReactNode;
  over?: boolean;
  pct: number;
  tiles: { label: string; value: ReactNode }[];
  /** يفتح العنصر المعروض. البطاقة كلها تصير مساحة لمس له */
  onOpen?: () => void;
  openLabel?: string;
  /** بلا هذه لا تظهر الأسهم، وتبقى المسافات نفسها */
  onPrev?: () => void;
  onNext?: () => void;
  prevLabel?: string;
  nextLabel?: string;
  place?: { at: number; of: number };
  /** المشاريع: منارة تضيء بنسبة الإنجاز (0 إلى 100) */
  beacon?: number;
  /** false: لا تكتب نسبة الإنجاز تحت المنارة */
  lit?: boolean;
  /** مراحل المشروع وحالتها، بجانب المنارة */
  stages?: Stage[];
  /** زر داخل البطاقة، كإقفال الشهر */
  action?: { label: string; run: () => void };
  /** الشهر: قمر بماء ينزل مع الصرف. drops عدد المصاريف، فكل إضافة تسقط عملة */
  moon?: { of: string; drops: number };
}

/** السحب يمينًا أو يسارًا للسابق والتالي، وقبله يتحرك العنصر مع الإصبع (onDrag) */
export function useSwipe({ onPrev, onNext, onDrag }: { onPrev?: () => void; onNext?: () => void; onDrag?: (dx: number) => void }) {
  const from = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      from.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    onTouchMove: (e: TouchEvent) => {
      const a = from.current;
      if (!a || !onDrag) return;
      const dx = e.touches[0].clientX - a.x;
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.touches[0].clientY - a.y)) onDrag(dx);
    },
    onTouchEnd: (e: TouchEvent) => {
      const a = from.current;
      from.current = null;
      onDrag?.(0);
      if (!a) return;
      const dx = e.changedTouches[0].clientX - a.x;
      if (Math.abs(dx) < 48 || Math.abs(e.changedTouches[0].clientY - a.y) > Math.abs(dx)) return;
      // التالي يأتي من جهة نهاية السطر: يسارًا بالعربية ويمينًا بالإنجليزية
      const next = document.documentElement.dir === "rtl" ? dx > 0 : dx < 0;
      (next ? onNext : onPrev)?.();
    },
    onTouchCancel: () => {
      from.current = null;
      onDrag?.(0);
    },
  };
}

const Arrow = ({ to, label, go }: { to: "start" | "end"; label?: string; go?: () => void }) =>
  go ? (
    <button type="button" aria-label={label} onClick={go} className="stage-arrow press relative z-10 grid size-9 shrink-0 place-items-center rounded-full after:absolute after:-inset-1 after:content-['']">
      <Chevron to={to} />
    </button>
  ) : (
    <span aria-hidden className="size-9 shrink-0" />
  );

/** السهمان وبينهما موضعك من العناصر، أسفل البطاقة */
export function StageNav({ onPrev, onNext, prevLabel, nextLabel, place }: Pick<FocusCardProps, "onPrev" | "onNext" | "prevLabel" | "nextLabel" | "place">) {
  return (
    <div className="flex h-9 items-center justify-center gap-3">
      <Arrow to="start" label={prevLabel} go={onPrev} />
      <span className="flex min-w-16 items-center justify-center gap-1.5 text-2xs text-white/75">
        {place && place.of > 1 && (place.of <= 8
          ? Array.from({ length: place.of }, (_, i) => <span key={i} aria-hidden className={cx("h-1.5 rounded-full transition-all", i === place.at ? "stage-dot-on w-5" : "w-1.5 bg-white/25")} />)
          : <bdi className="num">{place.at + 1} / {place.of}</bdi>)}
      </span>
      <Arrow to="end" label={nextLabel} go={onNext} />
    </div>
  );
}

const Title = (p: Pick<FocusCardProps, "title" | "onOpen" | "openLabel"> & { className?: string }) =>
  p.onOpen ? (
    <button type="button" onClick={p.onOpen} className={cx("block w-full truncate font-display text-2xl font-bold leading-snug after:absolute after:inset-0 after:content-['']", p.className)}>
      {p.openLabel && <span className="sr-only">{p.openLabel}</span>} {p.title}
    </button>
  ) : (
    <p className={cx("truncate font-display text-2xl font-bold leading-snug", p.className)}>{p.title}</p>
  );

const Bar = ({ pct, over, className }: { pct: number; over?: boolean; className?: string }) => (
  <div className={cx("h-1.5 overflow-hidden rounded-full bg-white/12", className)}>
    <div className={cx("bar-fill h-full rounded-full", over ? "stage-over" : "stage-fill")} style={{ width: `${pct}%` }} />
  </div>
);

const Tiles = ({ tiles }: Pick<FocusCardProps, "tiles">) => (
  <dl className="relative mx-auto grid w-full max-w-md grid-cols-3">
    {tiles.map((x) => (
      <div key={x.label} className="min-w-0 border-s border-white/10 px-1.5 first:border-s-0">
        <dt className="truncate text-xs text-white/70">{x.label}</dt>
        <dd className="num truncate text-sm font-bold leading-6">{x.value}</dd>
      </div>
    ))}
  </dl>
);

const STAGES = 4;
/** أربع مراحل على الأكثر، والجارية منها دائمًا */
function nearStages(all: Stage[]): Stage[] {
  const now = all.findIndex((x) => x.state !== "done");
  const from = Math.max(0, Math.min(all.length - STAGES, (now < 0 ? all.length : now) - 1));
  return all.slice(from, from + STAGES);
}

/**
 * بطاقة موحّدة لكل الأقسام: شيء واحد في كل مرة (مشروع أو شهر، والأحداث في EventDeck)
 * والأسهم أو السحب للتنقل. نفس الارتفاع (.stage) في كل قسم حتى لا تقفز الصفحة.
 */
export function FocusCard(p: FocusCardProps) {
  const swipe = useSwipe({ onPrev: p.onPrev, onNext: p.onNext });

  if (p.beacon != null)
    return (
      <section className="stage stage-card relative flex flex-col px-4 pb-2 pt-3.5" {...swipe}>
        <div className="relative flex min-h-0 flex-1 items-center gap-1">
          <div className="min-w-0 flex-1 self-start">
            <Title {...p} className="text-start text-xl" />
            <div className="flex h-5 items-center gap-1 truncate text-xs text-white/75">{p.sub}</div>
            <p className="mt-2 text-xs text-white/75">{p.label}</p>
            <p className={cx("num block truncate text-start text-2xl font-bold leading-snug", p.over && "stage-warn")}>{p.value}</p>
            <Bar pct={p.pct} over={p.over} className="mb-2.5 mt-1" />
            {p.stages?.length ? (
              <ul aria-label="المراحل" className="space-y-1.5">
                {nearStages(p.stages).map((x) => (
                  <li key={x.id} data-state={x.state} className="stage-step">
                    <span className="min-w-0 flex-1 truncate" translate="no">{x.title}</span>
                    <span className="num shrink-0 text-xs">{x.note}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <dl className="space-y-1">
                {p.tiles.map((x) => (
                  <div key={x.label} className="flex items-baseline justify-between gap-2 text-sm">
                    <dt className="truncate text-xs text-white/70">{x.label}</dt>
                    <dd className="num truncate font-bold">{x.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <div className="relative shrink-0 self-end text-center">
            <Beacon progress={p.beacon} className="beacon" />
            {p.lit !== false && <p className="stage-lit text-xs text-white/75">الإنجاز <b className="num text-white">{Math.round(p.beacon)}٪</b></p>}
          </div>
        </div>
        <StageNav {...p} />
      </section>
    );

  if (p.moon)
    return (
      <section className="stage stage-card relative flex flex-col px-4 py-3" {...swipe}>
        <div className="flex items-center justify-between gap-2">
          <Arrow to="start" label={p.prevLabel} go={p.onPrev} />
          <div className="min-w-0 text-center">
            <Title {...p} className="text-lg" />
            <div className="flex h-7 max-w-full items-center justify-center gap-1 text-xs text-white/75">{p.sub}</div>
          </div>
          <Arrow to="end" label={p.nextLabel} go={p.onNext} />
        </div>
        <div className="my-auto flex items-center gap-4 py-2">
          <Moon pct={p.pct} over={p.over} of={p.moon.of} drops={p.moon.drops} />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-white/75">{p.label}</p>
            <p className={cx("num truncate text-start text-2xl font-bold leading-snug", p.over && "stage-warn")}>{p.value}</p>
            {p.action && <button type="button" onClick={p.action.run} className="stage-act press mt-2.5">{p.action.label}</button>}
          </div>
        </div>
        <Tiles tiles={p.tiles} />
      </section>
    );

  return (
    <section className="stage stage-card relative flex flex-col justify-center px-5 pt-3 text-center" {...swipe}>
      <Title {...p} />
      <div className="flex h-6 items-center justify-center gap-1 text-xs text-white/75">{p.sub}</div>
      <p className="mt-1.5 text-xs text-white/75">{p.label}</p>
      <p className={cx("num truncate font-display text-4xl font-bold leading-tight", p.over && "stage-warn")}>{p.value}</p>
      <Bar pct={p.pct} over={p.over} className="mx-auto mb-4 mt-1 w-full max-w-xs" />
      <Tiles tiles={p.tiles} />
      <StageNav {...p} />
    </section>
  );
}

/** بطاقة الماء أعلى الأحداث: الباقي من الميزانية، والماء يتموّج باللمس وينزل مع الصرف */
export function SeaCard({ badge, label, value, over, pct, lines = [], of, drops }: { badge?: ReactNode; label: ReactNode; value: ReactNode; over?: boolean; pct: number; lines?: { label: string; value: ReactNode }[]; of?: string; drops?: number }) {
  return (
    <div className="sea-card">
      <Tank level={remainLevel(pct, over)} over={over} of={of} drops={drops} />
      <div className="relative flex items-center justify-between gap-3">
        <span className={cx("sea-badge", !badge && "invisible")}>{badge ?? "…"}</span>
        <span className="shrink-0 text-xs text-white/65">المس الماء للتموج</span>
      </div>
      <div className="relative mt-auto flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs text-white/75">{label}</p>
          <p className={cx("num truncate text-start text-[1.75rem] font-bold leading-tight", over && "stage-warn")}>{value}</p>
        </div>
        <dl className="shrink-0 pb-0.5 text-2xs leading-[1.7] text-white/80">
          {lines.map((x) => <div key={x.label} className="flex gap-1"><dt>{x.label}:</dt><dd className="num font-bold">{x.value}</dd></div>)}
        </dl>
      </div>
    </div>
  );
}

/** مكان البطاقة في رأس اللوحة، ليملأه قسم «مصروف البيت» ببياناته */
export const HeaderSlot = createContext<HTMLElement | null>(null);
export function InHeader({ children }: { children: ReactNode }) {
  const el = useContext(HeaderSlot);
  return el ? createPortal(children, el) : null;
}

/** أزرار المستوى الثاني تحت تبويبات الزجاج، بنفس الارتفاع في كل قسم */
export function SubTabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: { key: T; label: string }[]; value: T; onChange: (key: T) => void }) {
  return (
    <nav aria-label={label} className="no-scrollbar -mx-1 flex min-h-11 items-center gap-2 overflow-x-auto px-1">
      {tabs.map((c) => (
        <button
          key={c.key}
          type="button"
          aria-current={c.key === value ? "true" : undefined}
          onClick={() => onChange(c.key)}
          className={cx(
            "press min-h-9 shrink-0 rounded-full px-3 text-sm min-[360px]:px-4 font-semibold transition",
            c.key === value ? "bg-teal-900 text-white shadow-sm" : "bg-surface/70 text-ink-700 ring-1 ring-sand-200 hover:bg-surface",
          )}
        >
          {c.label}
        </button>
      ))}
    </nav>
  );
}
