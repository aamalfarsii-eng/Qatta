// أقسام «فواتيري»: الفاتورة مرة واحدة على الجهاز، ونعرف أين سُجّلت من علامتها في بنود المشاريع والأحداث.
import type { EventSummary, ExpenseItem } from "../types/budget.ts";
import type { Bill } from "./bills.ts";
import { invoiceMark } from "./projectInvoices.ts";

export type BillSection = "all" | "personal" | "projects" | "events" | "warranty";

/** أرقام الفواتير المسجلة في بنود الحدث، بلا تكرار */
export function billIdsOf(items: Pick<ExpenseItem, "notes">[]): string[] {
  return [...new Set(items.map((i) => invoiceMark(i.notes)?.id).filter((x): x is string => !!x))];
}

type Place = Pick<EventSummary, "id" | "name" | "type" | "billIds">;
export interface BillPlace<P extends Place = Place> { place: P; bills: Bill[]; /** كل فواتيرها، ومنها ما ليس محفوظًا هنا */ total: number }

/** فواتير كل مشروع أو حدث تحت اسمه. الفاتورة الموزعة على وجهتين تظهر تحت كل واحدة */
export function billPlaces<P extends Place>(bills: Bill[], events: P[], projects: boolean): BillPlace<P>[] {
  const byId = new Map(bills.map((b) => [b.id, b]));
  return events
    .filter((e) => (e.type === "project") === projects && !!e.billIds?.length)
    .map((place) => ({ place, total: place.billIds!.length, bills: place.billIds!.map((id) => byId.get(id)).filter((b): b is Bill => !!b).sort((a, b) => b.date.localeCompare(a.date)) }));
}

/** ما لم يُسجّل في أي مشروع أو حدث */
export function personalBills(bills: Bill[], events: Place[]): Bill[] {
  const used = new Set(events.flatMap((e) => e.billIds ?? []));
  return bills.filter((b) => !used.has(b.id));
}

/** لها ضمان مكتوب، الأقرب انتهاءً أولًا ثم المنتهي */
export function warrantyBills(bills: Bill[], today: string): Bill[] {
  const key = (b: Bill) => {
    const days = b.products.map((p) => p.until).filter(Boolean).sort();
    const next = days.find((d) => d >= today);
    return next ? "0" + next : "1" + days[days.length - 1];
  };
  return bills.filter((b) => b.products.some((p) => p.until)).sort((a, b) => key(a).localeCompare(key(b)));
}

export function billsByMonth(bills: Bill[]): { key: string; bills: Bill[] }[] {
  const out = new Map<string, Bill[]>();
  for (const b of bills) out.set(b.date.slice(0, 7), [...(out.get(b.date.slice(0, 7)) ?? []), b]);
  return [...out].map(([key, list]) => ({ key, bills: list })).sort((a, b) => b.key.localeCompare(a.key));
}
