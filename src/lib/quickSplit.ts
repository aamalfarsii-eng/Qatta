// «قطة سريعة»: قسمة مبلغ على عدد أشخاص مع إكرامية اختيارية وتقريب للأعلى.
// كل واحد يدفع نفس المبلغ، والتقريب دائمًا للأعلى حتى ما ينقص المجموع.

export interface QuickSplit {
  /** المجموع بعد الإكرامية */
  grand: number;
  /** على كل واحد */
  each: number;
  /** الزيادة الناتجة عن التقريب */
  surplus: number;
}

const cents = (v: number) => Math.round(v * 100) / 100;

export function quickSplit(total: number, people: number, tipPct = 0, roundUp = false): QuickSplit | null {
  if (!(total > 0) || !Number.isFinite(total) || !(people >= 1)) return null;
  const n = Math.floor(people);
  const grand = cents(total * (1 + Math.max(0, tipPct) / 100));
  // نقسم بالهللات ونقرّب للأعلى
  let each = Math.ceil(Math.round(grand * 100) / n) / 100;
  if (roundUp) each = Math.ceil(each - 1e-9);
  return { grand, each, surplus: cents(each * n - grand) };
}
