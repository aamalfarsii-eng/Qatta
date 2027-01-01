// ماذا دفع مشارك واحد بالضبط: بنوده مجموعة بالتصنيف، وتحويلاته.
import type { EventBundle, ExpenseItem } from "../types/budget.ts";
import { CATEGORY_LABELS } from "../types/budget.ts";
import { currencyDecimals, isQattaItem, itemActualBase, itemPayers, itemSplitIssue, splitPayerUnits } from "./accounting.ts";
import { entryDate, settlementItems } from "./income.ts";

export interface PaidLine {
  item: ExpenseItem;
  title: string;
  date: string;
  /** ما دفعه هو من البند، بالعملة الأساسية. سالب = استرجاع أو دخل استلمه */
  amount: number;
  /** البند كله، إذا دفعه معه غيره */
  whole: number | null;
  income: boolean;
  /** بياناته ناقصة فلا يدخل الحساب حتى يُصلح (نفس قاعدة computeBalances) */
  invalid: boolean;
}
export interface PaidGroup { name: string; total: number; lines: PaidLine[] }
export interface PaidBy {
  /** يساوي «دفع» في الأرصدة تمامًا */
  total: number;
  count: number;
  groups: PaidGroup[];
  transfers: { id: string; other: string; amount: number; date: string; out: boolean }[];
}

export function paidBy(bundle: EventBundle, participantId: string): PaidBy {
  const currency = bundle.event.baseCurrency;
  const f = 10 ** currencyDecimals(currency);
  const units = (v: number) => Math.round(v * f);
  const income = new Set((bundle.income ?? []).map((i) => i.id));
  const groups = new Map<string, PaidGroup>();
  for (const item of settlementItems(bundle)) {
    if (!isQattaItem(item)) continue;
    const all = units(itemActualBase(item, currency) ?? 0);
    const mine = splitPayerUnits(item, all).get(participantId);
    if (!mine) continue;
    const isIncome = income.has(item.id);
    const key = isIncome ? "income" : item.categoryKey;
    const name = isIncome ? "دخل استلمه" : bundle.categories.find((c) => c.key === key)?.name || CATEGORY_LABELS[item.categoryKey] || "مصروفات عامة";
    const g = groups.get(key) ?? { name, total: 0, lines: [] };
    groups.set(key, g);
    const invalid = !!itemSplitIssue(item, bundle.participants);
    g.lines.push({ item, title: item.title || item.vendor || name, date: entryDate(item), amount: mine / f, whole: itemPayers(item).length > 1 ? all / f : null, income: isIncome, invalid });
    if (!invalid) g.total = (units(g.total) + mine) / f;
  }
  const list = [...groups.values()].sort((a, b) => b.total - a.total);
  for (const g of list) g.lines.sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount);
  const nameOf = (id: string) => bundle.participants.find((p) => p.id === id)?.displayName;
  const transfers = bundle.settlements.flatMap((s) => {
    const out = s.fromParticipantId === participantId;
    const other = nameOf(out ? s.toParticipantId : s.fromParticipantId);
    return other && (out || s.toParticipantId === participantId) ? [{ id: s.id, other, amount: s.amount, date: s.completedAt, out }] : [];
  }).sort((a, b) => b.date.localeCompare(a.date));
  return { total: list.reduce((a, g) => a + units(g.total), 0) / f, count: list.reduce((a, g) => a + g.lines.length, 0), groups: list, transfers };
}
