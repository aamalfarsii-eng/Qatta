"use client";

import type { ReactNode } from "react";
import { getLang } from "@/lib/i18n";
import { fit } from "@/lib/fit";
import { remainLevel } from "@/lib/water";
import { BigMoney, Chevron, InSlot, Tiles, useSwipe, type Tile } from "../Scene";
import { Tank } from "../visual/Tank";
import { cx } from "../ui";

const R = 46;

/**
 * رأس «مصروف البيت»: كرة الشهر. بداخلها ماء بقدر المتبقي من دخل الشهر، ينزل مع الصرف ويحمرّ عند العجز،
 * وحولها أيام الشهر والقوس ما مضى منها. فوقها الشهر والبيت، وتحتها المربعات.
 */
export function MonthDial({ of, title, house, label, value, over = false, pct, days, today, caption, tiles, onPrev, onNext }: {
  of: string;
  /** الشهر المعروض */
  title: string;
  /** زر اختيار البيت */
  house?: ReactNode;
  label: ReactNode;
  value: string;
  over?: boolean;
  /** نسبة المصروف من المتاح */
  pct: number;
  /** أيام الشهر */
  days: number;
  /** ما مضى منه: 0 لشهر لم يبدأ، وعدد أيامه لشهر انتهى */
  today: number;
  caption?: ReactNode;
  tiles: Tile[];
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const swipe = useSwipe({ onPrev, onNext });
  // الأيام تمشي باتجاه القراءة من أعلى الكرة
  const side = getLang() === "en" ? 1 : -1;
  const at = (day: number, r: number) => {
    const a = ((day - 1) / days) * 2 * Math.PI;
    return { x: +(Math.sin(a) * r * side).toFixed(2), y: +(-Math.cos(a) * r).toFixed(2) };
  };
  const live = today > 0 && today < days;
  const end = at(live ? today : 1, R);
  const far = today - 1 > days / 2 ? 1 : 0;
  const turn = side === 1 ? 1 : 0;
  return (
    <>
      <InSlot at="scene">
        <section className="scene is-globe" data-over={over || undefined} {...swipe}>
          <div aria-hidden className="vista globe-sky" />
          <div className="scene-bar">
            <div className="month-pick">
              {onPrev && <button type="button" aria-label="الشهر السابق" onClick={onPrev} className="press"><Chevron to="start" size={18} /></button>}
              <h2>{title}</h2>
              {onNext && <button type="button" aria-label="الشهر التالي" onClick={onNext} className="press"><Chevron to="end" size={18} /></button>}
            </div>
            {house}
          </div>
          <div className="globe" data-over={over || undefined}>
            <svg aria-hidden viewBox="-62 -62 124 124">
              {Array.from({ length: days }, (_, i) => {
                const a = at(i + 1, R + 3), b = at(i + 1, R + (i % 7 ? 5 : 7.2));
                return <path key={i} d={`M${a.x} ${a.y} L${b.x} ${b.y}`} className="globe-tick" />;
              })}
              {live && today > 1 && <path d={`M0 ${-R} A${R} ${R} 0 ${far} ${turn} ${end.x} ${end.y}`} className="globe-arc" />}
              {today >= days && <circle r={R} className="globe-arc" />}
              {live && <circle cx={end.x} cy={end.y} r="2.7" className="globe-now" />}
            </svg>
            <div className="globe-ball">
              <Tank level={remainLevel(pct, over)} over={over} of={of} alive />
              <span aria-hidden className="globe-shade" />
              <div className="globe-text">
                <p className="text-xs">{label}</p>
                <p className={cx("globe-sum", over && "stage-warn")} style={fit(value)}><span className="num"><BigMoney text={value} /></span></p>
              </div>
            </div>
          </div>
          {caption && <div className="globe-foot">{caption}</div>}
        </section>
      </InSlot>
      <InSlot at="tiles"><Tiles tiles={tiles} className="on-edge" /></InSlot>
    </>
  );
}
