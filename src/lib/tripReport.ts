// التقرير الختامي للحدث: تكلفة كل مشارك موزعة على الأقسام، وما دفعه، وصافي رصيده.
// يعتمد على نفس قواعد القطة (الحصص والتقسيم المخصص وعدة دافعين) حتى تطابق الأرقام شاشة التسوية.
import { computeBalances, isQattaItem, itemActualBase, itemPlannedBase, itemSplitIssue, money, splitItemUnits } from "./accounting.ts";
import { CATEGORY_LABELS } from "../types/budget.ts";
import type { EventBundle } from "../types/budget.ts";

export interface PersonCost {
  participantId: string;
  name: string;
  /** نصيبه من كل قسم بعملة الحدث */
  byCategory: Record<string, number>;
  /** مجموع نصيبه (تكلفته الفعلية) */
  cost: number;
  paid: number;
  /** صافي التحويلات المسجلة: موجب = حوّل لغيره، سالب = استلم */
  transferred: number;
  removed?: boolean;
  /** موجب = له، سالب = عليه (بعد التحويلات المسجلة) */
  net: number;
}

export interface FinalReport {
  currency: string;
  /** الأقسام التي فيها مصروف فعلي، بالترتيب الأكبر أولًا */
  categories: { key: string; label: string; total: number }[];
  people: PersonCost[];
  total: number;
  /** بنود مدفوعة لم تدخل لأن تقسيمها غير صالح */
  skipped: number;
}

export function finalReport(b: EventBundle): FinalReport {
  const cur = b.event.baseCurrency;
  const { toCents, fromCents } = money(cur);
  const label = (key: string) => b.categories.find((c) => c.key === key)?.name || CATEGORY_LABELS[key as keyof typeof CATEGORY_LABELS] || key;
  const cells = new Map<string, Map<string, number>>(); // participant -> category -> cents
  const catTotals = new Map<string, number>();
  let skipped = 0;
  for (const item of b.items) {
    if (!isQattaItem(item)) continue;
    if (itemSplitIssue(item, b.participants)) { skipped++; continue; }
    const cents = toCents(itemActualBase(item, cur) ?? 0);
    if (!cents) continue;
    const shares = splitItemUnits(item, b.participants, cents);
    if (!shares.size) continue;
    catTotals.set(item.categoryKey, (catTotals.get(item.categoryKey) ?? 0) + cents);
    for (const [pid, c] of shares) {
      const row = cells.get(pid) ?? new Map<string, number>();
      row.set(item.categoryKey, (row.get(item.categoryKey) ?? 0) + c);
      cells.set(pid, row);
    }
  }
  const balances = new Map(computeBalances(b).map((x) => [x.participantId, x]));
  const categories = [...catTotals].sort((a, z) => z[1] - a[1]).map(([key, c]) => ({ key, label: label(key), total: fromCents(c) }));
  const people = b.participants.map((p) => {
    const row = cells.get(p.id) ?? new Map<string, number>();
    const byCategory: Record<string, number> = {};
    let sum = 0;
    for (const { key } of categories) { const c = row.get(key) ?? 0; byCategory[key] = fromCents(c); sum += c; }
    const bal = balances.get(p.id);
    return { participantId: p.id, name: p.displayName, byCategory, cost: fromCents(sum), paid: bal?.paid ?? 0, transferred: fromCents(toCents(bal?.settledOut ?? 0) - toCents(bal?.settledIn ?? 0)), net: bal?.net ?? 0, removed: !!p.removedAt };
  }).filter((p) => !p.removed || p.cost !== 0 || p.paid !== 0 || p.transferred !== 0 || Math.abs(p.net) > 0.004);
    // المحذوف يطلع بس لو له مبالغ في التقرير
  return { currency: cur, categories, people, total: fromCents([...catTotals.values()].reduce((a, c) => a + c, 0)), skipped };
}

/** صفوف جدول التقرير: الاسم، الأقسام، التكلفة، المدفوع، الصافي */
export function finalReportTable(r: FinalReport, fmt: (n: number) => string | number = (n) => n) {
  const head = ["المشارك", ...r.categories.map((c) => c.label), "تكلفته", "دفع", "تحويلات", "الصافي"];
  const rows = r.people.map((p) => [p.name, ...r.categories.map((c) => fmt(p.byCategory[c.key] ?? 0)), fmt(p.cost), fmt(p.paid), fmt(p.transferred), fmt(p.net)]);
  const foot = ["المجموع", ...r.categories.map((c) => fmt(c.total)), fmt(r.total), fmt(r.people.reduce((a, p) => a + p.paid, 0)), "", ""];
  return { head, rows, foot };
}

/** Build a personal statement by allow-listing fields. No other names, totals, links or notes. */
export function personalStatement(r: FinalReport, participantId: string) {
  if (r.skipped) return null;
  const p = r.people.find(person => person.participantId === participantId);
  if (!p) return null;
  return {
    name:p.name, currency:r.currency, paid:p.paid, cost:p.cost, net:p.net, transferred:p.transferred,
    categories:r.categories.filter(c=>p.byCategory[c.key]).map(c=>({label:c.label,amount:p.byCategory[c.key]})),
  };
}

export interface ItineraryDay {
  date: string;
  /** رقم اليوم داخل الرحلة (1…)، أو 0 لما قبلها/بعدها */
  index: number;
  items: { id: string; title: string; planned: number; actual: number | null }[];
  planned: number;
  actual: number;
}

/**
 * يومية الرحلة: كل يوم من البداية للنهاية مع بنوده المؤرخة (المخطط والفعلي بعملة الحدث)،
 * والبنود المؤرخة خارج الأيام تظهر قبلها أو بعدها، وغير المؤرخة تُعدّ فقط.
 */
export function itinerary(b: EventBundle): { days: ItineraryDay[]; undated: number } {
  const { startDate: start, endDate: end, baseCurrency: cur } = b.event;
  const { toCents, fromCents } = money(cur);
  const days = new Map<string, ItineraryDay>();
  const add = (d: Date) => d.toISOString().slice(0, 10);
  if (start && end && start <= end) {
    let i = 1;
    for (let d = new Date(start + "T00:00:00Z"); add(d) <= end && i <= 366; d.setUTCDate(d.getUTCDate() + 1), i++) {
      days.set(add(d), { date: add(d), index: i, items: [], planned: 0, actual: 0 });
    }
  }
  let undated = 0;
  const cents = new Map<string, { p: number; a: number }>();
  for (const item of b.items) {
    if (!item.dueDate) { undated++; continue; }
    const day = days.get(item.dueDate) ?? { date: item.dueDate, index: 0, items: [], planned: 0, actual: 0 };
    days.set(item.dueDate, day);
    const plannedBase = toCents(itemPlannedBase(item, cur));
    const actualBase = itemActualBase(item, cur);
    day.items.push({ id: item.id, title: item.title, planned: fromCents(plannedBase), actual: actualBase });
    const c = cents.get(item.dueDate) ?? { p: 0, a: 0 };
    c.p += plannedBase; c.a += toCents(actualBase ?? 0);
    cents.set(item.dueDate, c);
  }
  for (const [d, c] of cents) { const day = days.get(d)!; day.planned = fromCents(c.p); day.actual = fromCents(c.a); }
  return { days: [...days.values()].sort((x, y) => x.date.localeCompare(y.date)), undated };
}
