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

/** أقرب الدفعات التي لم يحن موعدها بعد، بموعد صريح فقط */
export function upcomingPays(bundle: EventBundle, today: Date = new Date(), max = 3): { title: string; amount: number; date: string }[] {
  if (bundle.event.archivedAt) return [];
  const explicit = new Set(bundle.items.filter((i) => i.dueDate).map((i) => i.id));
  return computeMilestones(bundle, today)
    .filter((m) => explicit.has(m.itemId) && !!m.dueDate && !m.overdue)
    .slice(0, max)
    .map((m) => ({ title: m.title, amount: m.remainingBase, date: m.dueDate! }));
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
    if (e.type !== "monthly" && !e.running && e.plannedTotal > 0 && e.actualTotal - e.plannedTotal > 0.004) {
      out.push({ eventId: e.id, kind: "over", name: e.name, currency: e.baseCurrency, amount: e.actualTotal - e.plannedTotal, text: "تجاوز الميزانية" });
    }
  }
  const rank = { overdue: 0, due: 1, over: 2 } as const;
  return out.sort((a, b) => rank[a.kind] - rank[b.kind]);
}

export const WARRANTY_WINDOW_DAYS = 30;

export interface WarrantyAlert {
  billId: string;
  product: string;
  vendor: string;
  until: string;
  days: number;
}

/** يميز ضمان المنتج: لو تغيّر تاريخه صار تنبيهًا جديدًا */
export const warrantyKey = (w: Pick<WarrantyAlert, "billId" | "product" | "until">) => [w.billId, w.product, w.until].join("|");

/** ضمانات تنتهي خلال 30 يومًا (من أرشيف الفواتير على الجهاز) */
export function warrantyAlerts(bills: { id: string; vendor: string; products: { name: string; until: string }[] }[], today: string): WarrantyAlert[] {
  const t = Date.parse(today);
  return bills
    .flatMap((b) =>
      b.products
        .filter((p) => p.until)
        .map((p) => ({ billId: b.id, product: p.name || "منتج", vendor: b.vendor, until: p.until, days: Math.round((Date.parse(p.until) - t) / 86400000) })),
    )
    .filter((a) => Number.isFinite(a.days) && a.days >= 0 && a.days <= WARRANTY_WINDOW_DAYS)
    .sort((a, b) => a.days - b.days);
}

export interface ContractWarranty {
  id: string;
  eventId: string;
  title: string;
  contractor: string | null;
  until: string;
  days: number;
}

/** ضمانات العقود والتوثيق في المشاريع الحالية، الأقرب انتهاءً أولًا */
export function contractWarranties(rows: { id: string; event_id: string; title: string; contractor: string | null; warranty: string | null }[], liveIds: Set<string>, today: string): ContractWarranty[] {
  const t = Date.parse(today);
  return rows
    .filter((r) => r.warranty && liveIds.has(r.event_id))
    .map((r) => ({ id: r.id, eventId: r.event_id, title: r.title, contractor: r.contractor, until: r.warranty!, days: Math.round((Date.parse(r.warranty!) - t) / 86400000) }))
    .filter((w) => Number.isFinite(w.days) && w.days >= 0 && w.days <= WARRANTY_WINDOW_DAYS)
    .sort((a, b) => a.days - b.days);
}

/** تنبيهات كل حدث معًا، لتظهر داخل سطره في القائمة */
export function alertsByEvent(alerts: Alert[]): Map<string, Alert[]> {
  const out = new Map<string, Alert[]>();
  for (const a of alerts) out.set(a.eventId, [...(out.get(a.eventId) ?? []), a]);
  return out;
}
