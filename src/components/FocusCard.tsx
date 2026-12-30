"use client";

import { createContext, useContext, useRef, type ReactNode, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import { cx } from "./ui";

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
}

/**
 * رأس موحّد لكل الأقسام: شيء واحد في كل مرة (حدث، مشروع، مصروف مشترك، أو شهر)
 * والأسهم أو السحب للتنقل. نفس الارتفاع والمواضع في كل قسم حتى لا تقفز الصفحة.
 */
export function FocusCard(p: FocusCardProps) {
  const from = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    from.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const a = from.current;
    from.current = null;
    if (!a) return;
    const dx = e.changedTouches[0].clientX - a.x;
    if (Math.abs(dx) < 48 || Math.abs(e.changedTouches[0].clientY - a.y) > Math.abs(dx)) return;
    // التالي يأتي من جهة نهاية السطر: يسارًا بالعربية ويمينًا بالإنجليزية
    const next = document.documentElement.dir === "rtl" ? dx > 0 : dx < 0;
    (next ? p.onNext : p.onPrev)?.();
  };
  const arrow = (to: "start" | "end", label: string | undefined, go?: () => void) =>
    go ? (
      <button type="button" aria-label={label} onClick={go} className="press relative z-10 grid size-11 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20">
        <Chevron to={to} />
      </button>
    ) : (
      <span aria-hidden className="size-11 shrink-0" />
    );

  return (
    <section className="relative px-5 pt-1 text-center [@media(max-height:480px)]:pt-0" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="flex items-center justify-between gap-2">
        {arrow("start", p.prevLabel, p.onPrev)}
        <div className="min-w-0 flex-1">
          {p.onOpen ? (
            <button type="button" onClick={p.onOpen} className="block w-full truncate font-display text-2xl font-bold leading-snug after:absolute after:inset-0 after:content-['']">
              {p.openLabel && <span className="sr-only">{p.openLabel}</span>} {p.title}
            </button>
          ) : (
            <p className="truncate font-display text-2xl font-bold leading-snug">{p.title}</p>
          )}
          <div className="flex h-6 items-center justify-center gap-1 text-xs text-white/75">{p.sub}</div>
        </div>
        {arrow("end", p.nextLabel, p.onNext)}
      </div>
      <p className="mt-1.5 text-xs text-white/75 [@media(max-height:480px)]:mt-0">{p.label}</p>
      <p className={cx("num truncate font-display text-4xl font-bold leading-tight [@media(max-height:480px)]:text-2xl", p.over && "text-[#ffb3a3]")}>{p.value}</p>
      <div className="mx-auto mt-1 h-1.5 max-w-xs overflow-hidden rounded-full bg-white/15">
        <div className={cx("bar-fill h-full rounded-full", p.over ? "bg-[#ff8d78]" : "bg-saffron-500")} style={{ width: `${p.pct}%` }} />
      </div>
      <dl className="mx-auto mt-2.5 grid max-w-md grid-cols-3 gap-2">
        {p.tiles.map((x) => (
          <div key={x.label} className="min-w-0 rounded-2xl bg-white/[0.08] px-1 py-1.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]">
            <dt className="truncate text-xs text-white/75">{x.label}</dt>
            <dd className="num truncate text-sm font-bold leading-6">{x.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-2 flex h-4 [@media(max-height:480px)]:mt-1 [@media(max-height:480px)]:h-2 items-center justify-center gap-1.5 text-2xs text-white/75">
        {p.place && p.place.of > 1 && (p.place.of <= 8
          ? Array.from({ length: p.place.of }, (_, i) => <span key={i} aria-hidden className={cx("h-1.5 rounded-full transition-all", i === p.place!.at ? "w-5 bg-white" : "w-1.5 bg-white/35")} />)
          : <bdi className="num">{p.place.at + 1} / {p.place.of}</bdi>)}
      </div>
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
