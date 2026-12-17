// التقرير الختامي للحدث: تكلفة كل مشارك موزعة على الأقسام، وما دفعه، وصافي رصيده.
// يعتمد على نفس قواعد القطة (الحصص والتقسيم المخصص وعدة دافعين) حتى تطابق الأرقام شاشة التسوية.
import { computeBalances, isQattaItem, itemActualBase, itemSplitIssue, money, splitItemUnits } from "./accounting.ts";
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
    return { participantId: p.id, name: p.displayName, byCategory, cost: fromCents(sum), paid: bal?.paid ?? 0, net: bal?.net ?? 0 };
  });
  return { currency: cur, categories, people, total: fromCents([...catTotals.values()].reduce((a, c) => a + c, 0)), skipped };
}

/** صفوف جدول التقرير: الاسم، الأقسام، التكلفة، المدفوع، الصافي */
export function finalReportTable(r: FinalReport, fmt: (n: number) => string | number = (n) => n) {
  const head = ["المشارك", ...r.categories.map((c) => c.label), "تكلفته", "دفع", "الصافي"];
  const rows = r.people.map((p) => [p.name, ...r.categories.map((c) => fmt(p.byCategory[c.key] ?? 0)), fmt(p.cost), fmt(p.paid), fmt(p.net)]);
  const foot = ["المجموع", ...r.categories.map((c) => fmt(c.total)), fmt(r.total), fmt(r.people.reduce((a, p) => a + p.paid, 0)), ""];
  return { head, rows, foot };
}
