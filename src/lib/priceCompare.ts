import { normalize, type Bill, type Product } from "./bills.ts";
import { qtyOf, unitPrice } from "./quantity.ts";

export interface PriceBefore { date: string; vendor: string; unit: number; diff: number }

/** آخر مرة انشرى نفس الصنف (بالباركود أو الاسم) في فاتورة أقدم بنفس العملة، وفرق سعر الوحدة */
export function priceBefore(bill: Bill, product: Product, all: Bill[]): PriceBefore | null {
  const total = Number(product.price);
  if (!(total > 0)) return null;
  const unit = unitPrice(total, qtyOf(product), bill.currency);
  const key = normalize(product.name || product.printed || "");
  const code = (product.barcode || "").trim();
  if (!key && !code) return null;
  let best: PriceBefore | null = null;
  for (const b of all) {
    if (b.id === bill.id || b.currency !== bill.currency || !b.date || !bill.date || b.date > bill.date) continue;
    for (const p of b.products) {
      const same = code ? (p.barcode || "").trim() === code : normalize(p.name || p.printed || "") === key;
      const t = Number(p.price);
      if (!same || !(t > 0)) continue;
      if (best && best.date >= b.date) continue;
      const u = unitPrice(t, qtyOf(p), b.currency);
      best = { date: b.date, vendor: b.vendor, unit: u, diff: Math.round((unit - u) * 1000) / 1000 };
    }
  }
  return best;
}
