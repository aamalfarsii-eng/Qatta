import { Tank } from "./Tank";
import { remainLevel } from "@/lib/water";

const R = 60;
const AROUND = 2 * Math.PI * R;

/** قمر الشهر: قوس نحاسي بقدر الباقي، وبداخله ماء بنفس القدر ينزل مع الصرف ويحمرّ عند العجز. الأرقام مكتوبة بجانبه */
export function Moon({ pct, over, drops, of }: { pct: number; over?: boolean; drops?: number; of?: string }) {
  const left = over ? 1 : Math.max(0, Math.min(1, 1 - (Number.isFinite(pct) ? pct : 0) / 100));
  return (
    <div aria-hidden className="moon" data-over={over || undefined}>
      <svg viewBox="0 0 132 132" className="moon-ring">
        <circle cx="66" cy="66" r={R} className="moon-track" />
        <circle cx="66" cy="66" r={R} className="moon-arc" strokeDasharray={`${left * AROUND} ${AROUND}`} />
      </svg>
      <div className="moon-core">
        <span className="moon-face"><i /><i /><i /><i /></span>
        <Tank level={remainLevel(pct, over)} over={over} drops={drops} of={of} />
        <span className="moon-shade" />
      </div>
    </div>
  );
}
