"use client";

import { useLayoutEffect, useRef, useState, type ReactNode, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import { fit } from "@/lib/fit";
import { sceneLevel } from "@/lib/water";
import { cx } from "./ui";
import { Icon, type IconName } from "./Icon";
import { Beacon } from "./visual/Beacon";
import { Tank } from "./visual/Tank";

export const Chevron = ({ to, size = 20 }: { to: "start" | "end"; size?: number }) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={to === "start" ? "rtl:-scale-x-100" : "ltr:-scale-x-100"}>
    <path d="m14.5 6-6 6 6 6" />
  </svg>
);

export interface Stage { id: string; title: string; note: string; state: "done" | "active" | "next" }
export interface Tile { label: string; value: ReactNode; tone?: "over" | "save" }

/** السحب يمينًا أو يسارًا للسابق والتالي */
export function useSwipe({ onPrev, onNext }: { onPrev?: () => void; onNext?: () => void }) {
  const from = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      from.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    onTouchEnd: (e: TouchEvent) => {
      const a = from.current;
      from.current = null;
      if (!a) return;
      const dx = e.changedTouches[0].clientX - a.x;
      if (Math.abs(dx) < 56 || Math.abs(e.changedTouches[0].clientY - a.y) * 1.5 > Math.abs(dx)) return;
      // التالي يأتي من جهة نهاية السطر: يسارًا بالعربية ويمينًا بالإنجليزية
      const next = document.documentElement.dir === "rtl" ? dx > 0 : dx < 0;
      (next ? onNext : onPrev)?.();
    },
    onTouchCancel: () => {
      from.current = null;
    },
  };
}

/** المبلغ كبير ورمز العملة بجانبه أصغر */
export function BigMoney({ text }: { text: string }) {
  const m = /^(.*\d)\s*(\D+)$/.exec(text);
  return m ? <>{m[1]} <small>{m[2]}</small></> : <>{text}</>;
}

/** ثلاثة مربعات زجاج على حافة المشهد */
export const Tiles = ({ tiles, className }: { tiles: Tile[]; className?: string }) => (
  <dl className={cx("tiles", className)}>
    {tiles.map((x) => (
      <div key={x.label} data-tone={x.tone} className="fit-box">
        <dt className="truncate">{x.label}</dt>
        <dd className="fit" style={typeof x.value === "string" ? fit(x.value) : undefined}><span className="num">{x.value}</span></dd>
      </div>
    ))}
  </dl>
);

/** ما يتسع له المشهد، والقائمة كاملة في سطر المشروع */
export const STAGES = 3;
/** ثلاث مراحل على الأكثر، والجارية منها دائمًا */
function nearStages(all: Stage[]): Stage[] {
  const now = all.findIndex((x) => x.state !== "done");
  const from = Math.max(0, Math.min(all.length - STAGES, (now < 0 ? all.length : now) - 1));
  return all.slice(from, from + STAGES);
}

/**
 * مشهد العنصر المختار أعلى القسم، ويتغير كلما اخترت غيره من القائمة.
 * الحدث: قمر وقارب على ماء بقدر الباقي، والرقم يطفو فيه. المشروع: منارته على البحر ومراحله بجانبها.
 */
export function Scene({ of, icon, name, note, label, value, over = false, pct, drops, onOpen, openLabel = "افتح", onPrev, onNext, beacon, lit = true, stages = [], art, bar, foot }: {
  /** معرّف العنصر المعروض */
  of: string;
  icon?: ReactNode;
  name?: ReactNode;
  /** الموعد بجانب الاسم */
  note?: ReactNode;
  label: ReactNode;
  value: string;
  over?: boolean;
  /** نسبة المصروف */
  pct: number;
  /** عدد البنود: زيادته تسقط عملة */
  drops?: number;
  onOpen?: () => void;
  openLabel?: string;
  onPrev?: () => void;
  onNext?: () => void;
  /** المشاريع: نسبة الإنجاز التي تضيء طوابق المنارة */
  beacon?: number;
  /** false: لا تُكتب النسبة على المنارة */
  lit?: boolean;
  stages?: Stage[];
  /** رسم آخر مكان المنارة: قمر الشهر */
  art?: ReactNode;
  /** بدل الاسم وزر الفتح */
  bar?: ReactNode;
  /** تحت الرقم مكان المراحل */
  foot?: ReactNode;
}) {
  const swipe = useSwipe({ onPrev, onNext });
  const rider = useRef<HTMLDivElement>(null);
  const build = beacon != null || art != null;
  return (
    <section className="scene" data-over={over || undefined} data-build={build || undefined} {...swipe}>
      {!build && <span aria-hidden className="scene-moon" />}
      {art}
      {beacon != null && <Beacon key={of} progress={beacon} className="beacon" />}
      {/* البحر بقارب ورقم يطفو، أو بمنارة: خزانان مختلفان، فلا يرث أحدهما الآخر عند الانتقال بين الأقسام */}
      <Tank key={build ? "beacon" : "boat"} level={build ? 0.24 : sceneLevel(pct, over)} over={over} of={of} drops={drops} alive boat={!build} rider={build ? undefined : rider} />
      {bar && <div className="scene-bar">{bar}</div>}
      {name && (
        <div className="scene-bar">
          <p className="scene-name">{icon}<b className="min-w-0 truncate" translate="no">{name}</b>{note && <span className="scene-note truncate"><span aria-hidden>· </span>{note}</span>}</p>
          {onOpen && <button type="button" onClick={onOpen} className="scene-open press">{openLabel} <Chevron to="end" size={16} /></button>}
        </div>
      )}
      {build ? (
        <div className="scene-plan">
          <p className="truncate text-xs text-white/75">{label}</p>
          <p className={cx("scene-left", over && "stage-warn")} style={fit(value)}><span className="num"><BigMoney text={value} /></span></p>
          {foot}
          {stages.length > 0 && (
            <ul aria-label="المراحل" className="mt-1.5 space-y-0.5">
              {nearStages(stages).map((x) => (
                <li key={x.id} data-state={x.state} className="stage-step">
                  <span className="min-w-0 truncate" translate="no">{x.title}</span>
                  <span className="shrink-0 text-xs font-normal"><span className="num">{x.note}</span></span>
                </li>
              ))}
            </ul>
          )}
          {beacon != null && lit && <span className="sr-only">{`الإنجاز ${Math.round(beacon)}٪`}</span>}
        </div>
      ) : (
        <div ref={rider} className="scene-float">
          <p className="text-sm">{label}</p>
          <p key={of} className="scene-sum" style={fit(value)}><span className="num"><BigMoney text={value} /></span></p>
        </div>
      )}
    </section>
  );
}

/** مكان مشهد الشهر في رأس الصفحة ومكان مربعاته قبل التبويبات، مثل بقية الأقسام. بياناته تعيش داخل القسم نفسه */
export const TOP_SLOT = { scene: "top-scene", tiles: "top-tiles" } as const;
export function InSlot({ at, children }: { at: keyof typeof TOP_SLOT; children: ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setEl(document.getElementById(TOP_SLOT[at])), [at]);
  return el && createPortal(children, el);
}

/** أزرار المستوى الثاني تحت تبويبات الزجاج، بنفس الارتفاع في كل قسم */
export function SubTabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: { key: T; label: string; icon?: IconName }[]; value: T; onChange: (key: T) => void }) {
  return (
    <nav aria-label={label} className="no-scrollbar -mx-4 flex min-h-11 items-center gap-2 overflow-x-auto px-4">
      {tabs.map((c) => (
        <button
          key={c.key}
          type="button"
          aria-current={c.key === value ? "true" : undefined}
          onClick={() => onChange(c.key)}
          className={cx(
            "sub-tab press inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm min-[360px]:px-3.5 font-semibold transition",
            c.key === value ? "bg-teal-900 text-white shadow-sm" : "bg-surface/70 text-ink-700 ring-1 ring-sand-200 hover:bg-surface",
          )}
        >
          {c.icon && <Icon name={c.icon} size={17} />}
          {c.label}
        </button>
      ))}
    </nav>
  );
}
