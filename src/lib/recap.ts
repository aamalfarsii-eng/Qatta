// «ملخص الرحلة»: أرقام القصة المتحركة اللي تنعرض وتنشارك بعد الرحلة أو المناسبة.
// كل الأرقام بالعملة الأساسية للحدث ومن المصروف الفعلي فقط.

import type { CategoryKey, EventBundle } from "../types/budget.ts";
import { CATEGORY_LABELS } from "../types/budget.ts";
import { computeBalances, computeCategoryBreakdown, computeTotals, eventDays, itemActualBase, simplifyDebts } from "./accounting.ts";

export interface Recap {
  name: string;
  currency: string;
  /** عدد الأيام لو الحدث له تاريخ بداية ونهاية */
  days: number;
  people: number;
  items: number;
  total: number;
  /** متوسط نصيب الحصة الواحدة */
  perShare: number;
  /** متوسط اليوم */
  perDay: number;
  top: { key: CategoryKey; name: string; amount: number; percent: number } | null;
  biggest: { title: string; amount: number } | null;
  payer: { name: string; amount: number } | null;
  /** كم تحويل لو كل مدين حوّل لكل دائن، مقابل التحويلات بعد التقليل */
  naiveTransfers: number;
  transfers: number;
  /** نسبة الصرف من الميزانية المخططة (مع الاحتياطي) */
  budgetUsed: number | null;
}

export function buildRecap(b: EventBundle): Recap | null {
  const cur = b.event.baseCurrency;
  const totals = computeTotals(b);
  if (!(totals.actualTotal > 0)) return null;
  const people = b.participants.filter((p) => !p.removedAt);
  const days = b.event.startDate && b.event.endDate && b.event.startDate <= b.event.endDate ? eventDays(b.event.startDate, b.event.endDate) : 0;

  const cats = computeCategoryBreakdown(b).filter((c) => c.actual > 0).sort((a, z) => z.actual - a.actual);
  const topCat = cats[0];

  let biggest: Recap["biggest"] = null;
  for (const it of b.items) {
    const v = itemActualBase(it, cur);
    if (v != null && v > 0 && (!biggest || v > biggest.amount)) biggest = { title: it.title || it.vendor || CATEGORY_LABELS[it.categoryKey], amount: v };
  }

  const balances = computeBalances(b);
  const topPaid = [...balances].sort((a, z) => z.paid - a.paid)[0];
  // قبل التسوية: صافي كل واحد بدون التحويلات المسجلة
  const nets = balances.map((x) => ({ participantId: x.participantId, net: x.paid - x.owed }));
  const debtors = nets.filter((x) => x.net < -0.004).length;
  const creditors = nets.filter((x) => x.net > 0.004).length;

  return {
    name: b.event.name,
    currency: cur,
    days,
    people: people.length,
    items: b.items.filter((i) => (i.actualAmount ?? 0) > 0).length,
    total: totals.actualTotal,
    perShare: totals.totalWeight > 0 ? totals.actualTotal / totals.totalWeight : 0,
    perDay: days ? totals.actualTotal / days : 0,
    top: topCat ? { key: topCat.key, name: CATEGORY_LABELS[topCat.key], amount: topCat.actual, percent: Math.round((100 * topCat.actual) / totals.actualTotal) } : null,
    biggest,
    payer: topPaid && topPaid.paid > 0 ? { name: topPaid.displayName, amount: topPaid.paid } : null,
    naiveTransfers: debtors * creditors,
    transfers: simplifyDebts(nets, cur).length,
    budgetUsed: totals.plannedWithContingency > 0 ? Math.round((100 * totals.actualTotal) / totals.plannedWithContingency) : null,
  };
}
