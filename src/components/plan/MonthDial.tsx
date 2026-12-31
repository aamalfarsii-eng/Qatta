"use client";

import type { ReactNode } from "react";
import { getLang } from "@/lib/i18n";
import { remainLevel } from "@/lib/water";
import { Chevron, InSlot, Scene, Tiles, type Tile } from "../Scene";

export interface DayMark { day: number; kind: "income" | "paid" | "due" }

const R = 46;
const MOON = 38;

/**
 * قمر الشهر: حوله أيام الشهر، والقوس ما مضى منها، والنقاط مواعيد الدخل والمصاريف الثابتة.
 * وبداخله ماء بقدر المتبقي ينزل مع الصرف ويحمرّ عند العجز.
 */
function MonthMoon({ days, today, current, marks, pct, over }: { days: number; today: number; current: boolean; marks: DayMark[]; pct: number; over: boolean }) {
  // الأيام تمشي باتجاه القراءة من أعلى القمر
  const side = getLang() === "en" ? 1 : -1;
  const at = (day: number, r: number) => {
    const a = ((day - 1) / days) * 2 * Math.PI;
    return { x: +(Math.sin(a) * r * side).toFixed(2), y: +(-Math.cos(a) * r).toFixed(2) };
  };
  const live = current && today > 0;
  const end = at(live ? today : 1, R);
  const far = today - 1 > days / 2 ? 1 : 0;
  const top = MOON - remainLevel(pct, over) * MOON * 2;
  return (
    <svg aria-hidden viewBox="-57 -57 114 114" className="moon" data-over={over || undefined}>
      <defs>
        <clipPath id="moon-clip"><circle r={MOON} /></clipPath>
        <radialGradient id="moon-lit" cx="0.38" cy="0.34" r="0.75"><stop offset="0" stopColor="#fff8ec" /><stop offset="0.75" stopColor="#f2dcb6" /><stop offset="1" stopColor="#d9b98a" /></radialGradient>
      </defs>
      {Array.from({ length: days }, (_, i) => {
        const a = at(i + 1, R + 4), b = at(i + 1, R + (i % 7 ? 6 : 8.5));
        return <path key={i} d={`M${a.x} ${a.y} L${b.x} ${b.y}`} className="moon-tick" />;
      })}
      <circle r={R} className="moon-track" />
      {live && today > 1 && <path d={`M0 ${-R} A${R} ${R} 0 ${far} ${side === 1 ? 1 : 0} ${end.x} ${end.y}`} className="moon-arc" />}
      {!live && today >= days && <circle r={R} className="moon-arc" />}
      <circle r={MOON} fill="url(#moon-lit)" />
      <g clipPath="url(#moon-clip)">
        <g className="moon-water" style={{ transform: `translateY(${top.toFixed(1)}px)` }}>
          <path d="M-114 0Q-104.5 -4 -95 0T-76 0T-57 0T-38 0T-19 0T0 0T19 0T38 0T57 0V90H-114Z" className="moon-wave" />
        </g>
      </g>
      {marks.map((m, i) => { const p = at(m.day, R + 5); return <circle key={i} cx={p.x} cy={p.y} r="3" className="moon-mark" data-kind={m.kind} />; })}
      {live && <circle cx={end.x} cy={end.y} r="4" className="moon-now" />}
    </svg>
  );
}

/** مشهد الشهر في رأس الصفحة، بنفس ترتيب المشاريع: الشهر والبيت، ثم المتبقي وقمر الشهر فوق البحر، ثم المربعات */
export function MonthDial({ of, title, house, label, value, over = false, pct, drops, days, today, current = false, marks = [], caption, tiles, onPrev, onNext }: {
  of: string;
  /** الشهر المعروض */
  title: string;
  /** زر اختيار البيت */
  house?: ReactNode;
  label: ReactNode;
  value: string;
  over?: boolean;
  pct: number;
  drops?: number;
  /** أيام الشهر */
  days: number;
  /** ما مضى منه: 0 لشهر لم يبدأ، وعدد أيامه لشهر انتهى */
  today: number;
  /** هو الشهر الجاري */
  current?: boolean;
  marks?: DayMark[];
  caption?: ReactNode;
  tiles: Tile[];
  onPrev?: () => void;
  onNext?: () => void;
}) {
  return (
    <>
      <InSlot at="scene">
        <Scene
          of={of} label={label} value={value} over={over} pct={pct} drops={drops} onPrev={onPrev} onNext={onNext}
          art={<MonthMoon days={days} today={today} current={current} marks={marks} pct={pct} over={over} />}
          foot={caption && <div className="month-foot">{caption}</div>}
          bar={
            <>
              <div className="month-pick">
                {onPrev && <button type="button" aria-label="الشهر السابق" onClick={onPrev} className="press"><Chevron to="start" size={18} /></button>}
                <h2>{title}</h2>
                {onNext && <button type="button" aria-label="الشهر التالي" onClick={onNext} className="press"><Chevron to="end" size={18} /></button>}
              </div>
              {house}
            </>
          }
        />
      </InSlot>
      <InSlot at="tiles"><Tiles tiles={tiles} className="on-edge" /></InSlot>
    </>
  );
}
