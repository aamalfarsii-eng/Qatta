"use client";

import { createContext, useContext, useRef, type ReactNode, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import { waterLevel } from "@/lib/water";
import { cx } from "./ui";
import { Beacon } from "./visual/Beacon";
import { Moon } from "./visual/Moon";
import { Tank } from "./visual/Tank";

export const Chevron = ({ to }: { to: "start" | "end" }) => (
  <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={to === "start" ? "rtl:-scale-x-100" : "ltr:-scale-x-100"}>
    <path d="m14.5 6-6 6 6 6" />
  </svg>
);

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
  /** الشهر: قمر يرتفع فيه الماء. drops عدد المصاريف، فكل إضافة تسقط عملة */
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

/**
 * رأس موحّد لكل الأقسام: شيء واحد في كل مرة (مشروع أو شهر، والأحداث في EventDeck)
 * والأسهم أو السحب للتنقل. نفس الارتفاع (.stage) في كل قسم حتى لا تقفز الصفحة.
 */
export function FocusCard(p: FocusCardProps) {
  const swipe = useSwipe({ onPrev: p.onPrev, onNext: p.onNext });

  if (p.beacon != null)
    return (
      <section className="stage relative -mb-3 flex flex-col px-5 pb-3 pt-1" {...swipe}>
        <Tank level={waterLevel(p.pct, p.over, 0.06, 0.26)} over={p.over} />
        <div className="relative flex min-h-0 flex-1 items-center gap-2">
          <div className="min-w-0 flex-1">
            <Title {...p} className="text-start" />
            <div className="flex h-6 items-center gap-1 truncate text-xs text-white/75">{p.sub}</div>
            <p className="mt-1 text-xs text-white/75">{p.label}</p>
            <p className={cx("num block truncate text-start text-3xl font-bold leading-tight", p.over && "stage-warn")}>{p.value}</p>
            <Bar pct={p.pct} over={p.over} className="mt-1" />
            <dl className="mt-2 space-y-0.5">
              {p.tiles.map((x) => (
                <div key={x.label} className="flex items-baseline justify-between gap-2 text-sm">
                  <dt className="truncate text-xs text-white/70">{x.label}</dt>
                  <dd className="num truncate font-bold">{x.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <Beacon progress={p.beacon} className="beacon shrink-0" />
        </div>
        <StageNav {...p} />
      </section>
    );

  if (p.moon)
    return (
      <section className="stage relative flex flex-col items-center px-5 pt-1 text-center" {...swipe}>
        <Title {...p} className="text-xl" />
        <div className="flex h-7 max-w-full items-center justify-center gap-1 text-xs text-white/75">{p.sub}</div>
        <div className="mt-1.5 flex w-full max-w-sm items-center justify-between">
          <Arrow to="start" label={p.prevLabel} go={p.onPrev} />
          <Moon pct={p.pct} over={p.over} of={p.moon.of} drops={p.moon.drops}>
            <p className="text-2xs leading-tight text-white/85">{p.label}</p>
            <p className="num max-w-full truncate text-xl font-bold leading-snug">{p.value}</p>
          </Moon>
          <Arrow to="end" label={p.nextLabel} go={p.onNext} />
        </div>
        <div className="mt-auto w-full"><Tiles tiles={p.tiles} /></div>
      </section>
    );

  return (
    <section className="stage relative flex flex-col justify-center px-5 pt-3 text-center" {...swipe}>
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
