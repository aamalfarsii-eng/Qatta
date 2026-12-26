import type { EventSummary } from "../types/budget.ts";

export interface HeroStats {
  active: number;
  /** حدث جارٍ الآن (بين البداية والنهاية) */
  ongoing: string | null;
  /** أقرب حدث قادم وكم يوم باقي */
  next: { name: string; days: number } | null;
  /** مجموع المصروف لو كل الأحداث النشطة بنفس العملة */
  spent: { amount: number; currency: string } | null;
  over: number;
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);

/** أرقام الرأس الحي: ملخص سريع لكل القائمة بدل صورة ثابتة */
export function heroStats(events: Pick<EventSummary, "name" | "startDate" | "endDate" | "archivedAt" | "actualTotal" | "plannedTotal" | "baseCurrency">[], today: string): HeroStats {
  const live = events.filter((e) => !e.archivedAt && !(e.endDate && e.endDate < today));
  const ongoing = live.find((e) => e.startDate && e.startDate <= today && (!e.endDate || e.endDate >= today))?.name ?? null;
  const next = live
    .filter((e) => e.startDate && e.startDate > today)
    .sort((a, b) => a.startDate!.localeCompare(b.startDate!))
    .map((e) => ({ name: e.name, days: dayDiff(today, e.startDate!) }))[0] ?? null;
  const curs = new Set(live.map((e) => e.baseCurrency));
  const spent = live.length && curs.size === 1 ? { amount: live.reduce((s, e) => s + e.actualTotal, 0), currency: [...curs][0] } : null;
  const over = live.filter((e) => e.plannedTotal > 0 && e.actualTotal > e.plannedTotal + 0.004).length;
  return { active: live.length, ongoing, next, spent, over };
}

export interface SharedTotals {
  count: number;
  planned: number;
  spent: number;
  /** null لو العملات مختلفة: لا مجموع له معنى */
  currency: string | null;
  over: number;
}

/** مجموع المصاريف المشتركة المعروضة في بطاقة «الشهري» */
export function sharedTotals(events: Pick<EventSummary, "actualTotal" | "plannedTotal" | "baseCurrency">[]): SharedTotals {
  const curs = new Set(events.map((e) => e.baseCurrency));
  return {
    count: events.length,
    planned: events.reduce((s, e) => s + e.plannedTotal, 0),
    spent: events.reduce((s, e) => s + e.actualTotal, 0),
    currency: curs.size === 1 ? [...curs][0] : null,
    over: events.filter((e) => e.plannedTotal > 0 && e.actualTotal > e.plannedTotal + 0.004).length,
  };
}

export function daysLabel(n: number): string {
  if (n === 1) return "بكرة";
  if (n === 2) return "بعد يومين";
  if (n <= 10) return `بعد ${n} أيام`;
  return `بعد ${n} يومًا`;
}
