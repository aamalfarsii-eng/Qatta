import type { BudgetCategory, CategoryKey } from "../types/budget.ts";
import { extractCategory } from "./parseExpense.ts";

const norm = (s: string) =>
  s.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/^ال/, "").trim();

/**
 * يقترح التصنيف من اسم البند أثناء الكتابة: يطابق أسماء التصنيفات الخاصة أولًا
 * (المشاريع والميزانية الشهرية)، ثم كلمات التصنيفات الأساسية. يرجع null إذا لم يتأكد.
 */
export function guessCategory(title: string, categories?: Pick<BudgetCategory, "key" | "name">[] | null): CategoryKey | null {
  const t = title.trim();
  if (t.length < 2) return null;
  const words = t.split(/\s+/).map(norm).filter((w) => w.length >= 3);
  if (categories?.length) {
    for (const c of categories) {
      const name = norm(c.name);
      const parts = c.name.split(/[\s/،,و]+/).map(norm).filter((w) => w.length >= 3);
      if (words.some((w) => name.includes(w) || parts.some((p) => w.includes(p) || p.includes(w)))) return c.key;
    }
  }
  const key = extractCategory(t);
  if (!key) return null;
  if (categories?.length && !categories.some((c) => c.key === key)) return null;
  return key;
}
