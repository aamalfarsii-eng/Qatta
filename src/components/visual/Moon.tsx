import type { ReactNode } from "react";
import { Tank } from "./Tank";
import { waterLevel } from "@/lib/water";

/** قمر الشهر: يرتفع فيه الماء بقدر المصروف من المتاح، ويحمرّ عند العجز، والرقم مكتوب فوقه */
export function Moon({ pct, over, drops, of, children }: { pct: number; over?: boolean; drops?: number; of?: string; children: ReactNode }) {
  return (
    <div className="moon" data-over={over || undefined}>
      <span aria-hidden className="moon-face"><i /><i /><i /><i /></span>
      <span className="moon-water"><Tank level={waterLevel(pct, over, 0.06, 0.94)} over={over} drops={drops} of={of} /></span>
      <span aria-hidden className="moon-shade" />
      <div className="relative z-10 grid justify-items-center px-3 text-center">{children}</div>
    </div>
  );
}
