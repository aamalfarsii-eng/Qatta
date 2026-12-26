// دمج فاتورة عُدّلت على جهازين قبل أن يتزامنا (SYN-02).
// الأساس آخر نسخة اتفق عليها الجهاز والسحابة. حقل تغيّر عند طرف واحد يؤخذ منه، بغض النظر عن ساعة الجهاز.
// حقل تغيّر عند الطرفين بقيمتين مختلفتين: الأحدث يبقى في الفاتورة، والنسخة الأخرى تُحفظ فاتورة مستقلة للمراجعة.
// النتيجة نفسها على الجهازين، فلو دمجا معًا لا ينتج تعديلان جديدان.
import type { Bill, Product } from "./bills.ts";

const FIELDS = ["receipt", "tax", "vendor", "ref", "date", "amount", "currency", "folder", "notes", "products"] as const;
type Field = (typeof FIELDS)[number];
const PRODUCT = ["name", "printed", "sku", "barcode", "price", "qty", "serial", "until"] as const;

const value = (b: Bill, k: Field): string =>
  k === "products" ? JSON.stringify(b.products.map((p: Product) => PRODUCT.map((f) => p[f] ?? ""))) : b[k] ?? "";
/** المرفق وبصمته يتحركان معًا */
const attachment = (b: Bill) => b.filename + "|" + (b.hash ?? "");

export interface BillMerge {
  bill: Bill;
  /** من أي نسخة يؤخذ ملف المرفق */
  file: "mine" | "theirs";
  /** النسخة التي خسرت حقلًا، تُحفظ كما كانت */
  loser: "mine" | "theirs" | null;
}

export function mergeBills(base: Bill, mine: Bill, theirs: Bill): BillMerge {
  const winner = mine.updated >= theirs.updated ? "mine" : "theirs";
  let clash = false;
  const pick = (read: (b: Bill) => string): "mine" | "theirs" => {
    const b = read(base), m = read(mine), t = read(theirs);
    if (m === t || t === b) return "mine";
    if (m === b) return "theirs";
    clash = true;
    return winner;
  };
  const side = { mine, theirs };
  const bill: Bill = { ...mine, updated: Math.max(mine.updated, theirs.updated) + 1 };
  for (const k of FIELDS) Object.assign(bill, { [k]: side[pick((b) => value(b, k))][k] });
  const file = pick(attachment);
  bill.filename = side[file].filename;
  bill.hash = side[file].hash;
  return { bill, file, loser: clash ? (winner === "mine" ? "theirs" : "mine") : null };
}

const CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
/** رقم ثابت لنسخة المراجعة، حتى ينتج الجهازان النسخة نفسها لا نسختين */
export function conflictId(id: string, updated: number): string {
  let h = 2166136261n;
  for (const c of id + "-" + updated) h = ((h ^ BigInt(c.charCodeAt(0))) * 1099511628211n) & 0xffffffffffffffffn;
  let code = "";
  for (let i = 0; i < 7; i++) { code += CHARS[Number(h % 32n)]; h /= 32n; }
  return id.slice(0, 5) + code;
}

export const CONFLICT_NOTE = "نسخة من تعديل متزامن على جهاز آخر. قارنها بالأصل ثم احذف الزائدة.";
export function conflictCopy(b: Bill): Bill {
  return { ...b, id: conflictId(b.id, b.updated), paper: "1", updated: b.updated + 1, notes: b.notes ? CONFLICT_NOTE + "\n" + b.notes : CONFLICT_NOTE };
}
