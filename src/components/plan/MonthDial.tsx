"use client";

import type { ReactNode } from "react";
import { getLang } from "@/lib/i18n";
import { fit } from "@/lib/fit";
import { remainLevel } from "@/lib/water";
import { BigMoney, Chevron, Tiles, useSwipe, type Tile } from "../Scene";
import { Tank } from "../visual/Tank";
import { cx } from "../ui";

export interface DayMark { day: number; kind: "income" | "paid" | "due" }

const R = 46;

/** الشهر المعروض والسهمان حوله. يبقى أعلى كل أقسام «مصروف البيت» */
export function MonthBar({ title, sub, onPrev, onNext }: { title: string; sub?: ReactNode; onPrev?: () => void; onNext?: () => void }) {
  return (
    <div className="month-bar">
      {onPrev && <button type="button" aria-label="الشهر السابق" onClick={onPrev} className="month-step press"><Chevron to="start" size={18} /></button>}
      <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
        <h2 className="shrink-0 text-base font-bold text-ink-900">{title}</h2>
        {sub}
      </div>
      {onNext && <button type="button" aria-label="الشهر التالي" onClick={onNext} className="month-step press"><Chevron to="end" size={18} /></button>}
    </div>
  );
}

/**
 * قمر الشهر: حوله أيام الشهر، والقوس ما مضى منها، والنقاط مواعيد الدخل والمصاريف الثابتة.
 * بداخله ماء بقدر المتبقي ينزل مع الصرف ويحمرّ عند العجز.
 */
export function MonthDial({ of, label, value, over = false, pct, drops, days, today, current = false, marks = [], caption, tiles, onPrev, onNext }: {
  of: string;
  label: ReactNode;
  value: string;
  over?: boolean;
  pct: number;
  drops?: number;
  /** أيام الشهر */
  days: number;
  /** ما مضى منه: 0 لشهر لم يبدأ، وعدد أيامه لشهر انتهى */
  today: number;
  /** هو الشهر الجاري، فتظهر علامة «اليوم» */
  current?: boolean;
  marks?: DayMark[];
  caption?: ReactNode;
  tiles: Tile[];
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const swipe = useSwipe({ onPrev, onNext });
  // الأيام تمشي باتجاه القراءة من أعلى القمر
  const side = getLang() === "en" ? 1 : -1;
  const at = (day: number, r: number) => {
    const a = ((day - 1) / days) * 2 * Math.PI;
    return { x: +(Math.sin(a) * r * side).toFixed(2), y: +(-Math.cos(a) * r).toFixed(2) };
  };
  const live = current && today > 0;
  const end = at(live ? today : 1, R);
  const far = today - 1 > days / 2 ? 1 : 0;
  const turn = side === 1 ? 1 : 0;
  const pay = marks.find((m) => m.kind === "income");
  const gap = pay ? Math.min(Math.abs(pay.day - today), days - Math.abs(pay.day - today)) : 9;
  const say = (day: number, text: string, cls: string) => {
    const p = at(day, R + 11.5);
    return <text x={p.x} y={p.y + 1.6} textAnchor="middle" className={cls}>{text}</text>;
  };
  return (
    <div className="stage is-month">
      <div className="dial" data-over={over || undefined} {...swipe}>
        <svg aria-hidden viewBox="-62 -62 124 124">
          {Array.from({ length: days }, (_, i) => {
            const a = at(i + 1, R + 3), b = at(i + 1, R + (i % 7 ? 5 : 7.2));
            return <path key={i} d={`M${a.x} ${a.y} L${b.x} ${b.y}`} className="dial-tick" />;
          })}
          {live && today > 1 && <path d={`M0 ${-R} A${R} ${R} 0 ${far} ${turn} ${end.x} ${end.y}`} className="dial-arc" />}
          {!live && today >= days && <circle r={R} className="dial-arc" />}
          {marks.map((m, i) => { const p = at(m.day, R + 4); return <circle key={i} cx={p.x} cy={p.y} r="1.9" className="dial-mark" data-kind={m.kind} />; })}
          {live && <circle cx={end.x} cy={end.y} r="2.7" className="dial-now" />}
          {pay && gap > 2 && say(pay.day, "الدخل", "dial-say")}
          {live && say(today, "اليوم", "dial-say is-now")}
        </svg>
        <div className="dial-moon">
          <Tank level={remainLevel(pct, over)} over={over} drops={drops} of={of} alive />
          <span aria-hidden className="dial-shade" />
          <div className="dial-text">
            <p className="text-xs">{label}</p>
            <p className={cx("dial-sum", over && "stage-warn")} style={fit(value)}><span className="num"><BigMoney text={value} /></span></p>
          </div>
        </div>
      </div>
      <div className="flex min-h-10 items-center justify-center gap-3 text-xs text-ink-500">{caption}</div>
      <Tiles tiles={tiles} />
    </div>
  );
}
