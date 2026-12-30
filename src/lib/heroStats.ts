import type { EventSummary } from "../types/budget.ts";

const dayDiff = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
const EPS = 0.004;

type Dated = Pick<EventSummary, "startDate" | "endDate">;

const isOngoing = (e: Dated, today: string) => !!e.startDate && e.startDate <= today && (e.endDate ? e.endDate >= today : e.startDate === today);

/** أي عنصر تبدأ به البطاقة العلوية: الجاري الآن، ثم أقرب قادم، ثم آخر ما تحدّث */
export function focusIndex(events: (Dated & Pick<EventSummary, "updatedAt">)[], today: string): number {
  if (!events.length) return -1;
  const ongoing = events.findIndex((e) => isOngoing(e, today));
  if (ongoing >= 0) return ongoing;
  let best = -1;
  events.forEach((e, i) => {
    if (e.startDate && e.startDate > today && (best < 0 || e.startDate < events[best].startDate!)) best = i;
  });
  if (best >= 0) return best;
  events.forEach((e, i) => {
    if (best < 0 || e.updatedAt > events[best].updatedAt) best = i;
  });
  return best;
}

/** موعد العنصر بكلمة: الآن، بعد كم يوم، أو انتهى */
export function whenLabel(e: Dated, today: string): string | null {
  if (isOngoing(e, today)) return "الآن";
  if (e.startDate && e.startDate > today) return daysLabel(dayDiff(today, e.startDate));
  if (e.endDate && e.endDate < today) return "انتهى موعده";
  return null;
}

/** الرقم الكبير في البطاقة: المتبقي، أو مقدار التجاوز، أو المصروف لو لا توجد ميزانية */
export function focusFigure(e: Pick<EventSummary, "plannedTotal" | "actualTotal">): { kind: "left" | "over" | "spent"; amount: number; pct: number } {
  if (!(e.plannedTotal > 0)) return { kind: "spent", amount: e.actualTotal, pct: 0 };
  const left = e.plannedTotal - e.actualTotal;
  const pct = Math.max(0, Math.min(100, (e.actualTotal / e.plannedTotal) * 100));
  return left < -EPS ? { kind: "over", amount: -left, pct } : { kind: "left", amount: Math.max(0, left), pct };
}

/** المشروع القائم: صافي الشهر، والشريط نسبة المصاريف من الدخل */
export function runningFigure(r: NonNullable<EventSummary["running"]>): { kind: "left" | "over"; amount: number; pct: number } {
  const pct = r.income > 0 ? Math.max(0, Math.min(100, (r.expenses / r.income) * 100)) : r.expenses > 0 ? 100 : 0;
  return { kind: r.net < -EPS ? "over" : "left", amount: Math.abs(r.net), pct };
}

export function daysLabel(n: number): string {
  if (n === 1) return "بكرة";
  if (n === 2) return "بعد يومين";
  if (n <= 10) return `بعد ${n} أيام`;
  return `بعد ${n} يومًا`;
}
