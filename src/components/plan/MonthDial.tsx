"use client";

import type { ReactNode } from "react";
import { Vista } from "../visual/Vista";
import { Chevron, InSlot, Scene, Tiles, type Tile } from "../Scene";

/** مشهد الشهر في رأس الصفحة، بنفس ترتيب المشاريع: الشهر والبيت، ثم المتبقي فوق حارة تضيء نوافذها بقدره وقمر يمشي مع أيام الشهر، ثم المربعات */
export function MonthDial({ of, title, house, label, value, over = false, pct, days, today, caption, tiles, onPrev, onNext }: {
  of: string;
  /** الشهر المعروض */
  title: string;
  /** زر اختيار البيت */
  house?: ReactNode;
  label: ReactNode;
  value: string;
  over?: boolean;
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
  return (
    <>
      <InSlot at="scene">
        <Scene
          of={of} label={label} value={value} over={over} onPrev={onPrev} onNext={onNext}
          vista={<Vista kind="month" left={over ? 0 : 1 - pct / 100} days={days} today={today} />}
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
