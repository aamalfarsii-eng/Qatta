// تنبيهات مالية داخل التطبيق: دفعات متأخرة أو قريبة، وتجاوز الميزانية.
// تُحسب من بيانات الحدث نفسها، فلا تحتاج خادمًا ولا صلاحيات إضافية.

import type { EventBundle, EventSummary } from "../types/budget.ts";
import { computeMilestones } from "./accounting.ts";

export const DUE_WINDOW_DAYS = 7;

export interface DueInfo {
  overdue: number;
  soon: number;
  /** مجموع المتبقي على الدفعات المتأخرة والقريبة بالعملة الأساسية */
  amount: number;
  /** أقرب موعد */
  next: string | null;
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

export function dueInfo(bundle: EventBundle, today: Date = new Date()): DueInfo | undefined {
  if (bundle.event.archivedAt) return undefined;
  const limit = new Date(today);
  limit.setDate(limit.getDate() + DUE_WINDOW_DAYS);
  const end = dayKey(limit);
  // الدفعات بموعد صريح فقط، حتى لا يتحول كل بند في الرحلة إلى تنبيه بتاريخ بدايتها
  const explicit = new Set(bundle.items.filter((i) => i.dueDate).map((i) => i.id));
  const ms = computeMilestones(bundle, today).filter((m) => explicit.has(m.itemId) && m.dueDate && m.dueDate <= end);
  if (!ms.length) return undefined;
  const overdue = ms.filter((m) => m.overdue).length;
  return { overdue, soon: ms.length - overdue, amount: ms.reduce((s, m) => s + m.remainingBase, 0), next: ms[0].dueDate };
}

export type Alert = { eventId: string; kind: "overdue" | "due" | "over"; name: string; text: string; currency: string; amount: number };

/** تنبيهات لوحة البداية، الأهم أولًا: المتأخر ثم القريب ثم التجاوز */
export function dashboardAlerts(events: EventSummary[]): Alert[] {
  const out: Alert[] = [];
  for (const e of events) {
    if (e.archivedAt) continue;
    const d = e.due;
    if (d?.overdue) out.push({ eventId: e.id, kind: "overdue", name: e.name, currency: e.baseCurrency, amount: d.amount, text: d.overdue === 1 ? "دفعة متأخرة" : `${d.overdue} دفعات متأخرة` });
    else if (d?.soon) out.push({ eventId: e.id, kind: "due", name: e.name, currency: e.baseCurrency, amount: d.amount, text: d.soon === 1 ? `دفعة خلال ${DUE_WINDOW_DAYS} أيام` : `${d.soon} دفعات خلال ${DUE_WINDOW_DAYS} أيام` });
    if (e.type !== "monthly" && e.plannedTotal > 0 && e.actualTotal - e.plannedTotal > 0.004) {
      out.push({ eventId: e.id, kind: "over", name: e.name, currency: e.baseCurrency, amount: e.actualTotal - e.plannedTotal, text: "تجاوز الميزانية" });
    }
  }
  const rank = { overdue: 0, due: 1, over: 2 } as const;
  return out.sort((a, b) => rank[a.kind] - rank[b.kind]);
}
