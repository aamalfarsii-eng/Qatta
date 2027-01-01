// بحث واحد لكل القوائم: يفهم الأرقام العربية والهندية (٠٠١ = 001)، والهمزات والتاء المربوطة والألف المقصورة،
// والتشكيل والمسافات الزايدة، وكلمات ناقصة، والمبالغ (1,200 = 1200 و45.5 = 45.50)، والتواريخ (1/1 = 2027-01-01).

import { toLatinDigits } from "./phone.ts";

export function searchNorm(text: string): string {
  return toLatinDigits(String(text ?? ""))
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u064b-\u065f\u0670ـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/٫/g, ".")
    .replace(/(\d)[,٬](?=\d{3}\b)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** صيغ إضافية يُبحث فيها: المبلغ بصيغه، والتاريخ يوم/شهر */
function variants(v: string | number): string[] {
  if (typeof v === "number") return Number.isFinite(v) ? [String(v), v.toFixed(2), String(Math.round(v))] : [];
  const out = [v];
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (d) {
    const [, y, m, day] = d;
    out.push(`${+day}/${+m}/${y}`, `${day}/${m}/${y}`, `${+day}/${+m}`, `${day}/${m}`);
  }
  const n = /^-?\d+(?:\.\d+)?$/.test(v) ? Number(v) : NaN;
  if (Number.isFinite(n)) out.push(String(n), n.toFixed(2));
  return out;
}

/** كل كلمة في البحث لازم تطلع في أي حقل، ولو جزء منه. الأرقام تنقارن بدون مسافات أو أصفار زايدة بعد الفاصلة */
export function matchesSearch(fields: (string | number | null | undefined)[], query: string): boolean {
  const q = searchNorm(query);
  if (!q) return true;
  const hay = fields.filter((f): f is string | number => f != null && f !== "").flatMap(variants).map(searchNorm);
  const joined = hay.join(" ");
  const tight = joined.replace(/\s+/g, "");
  // رقم مرجعي مثل INV-77 يلقاه «inv77»
  const squash = (v: string) => v.replace(/[\s\-_./#:]+/g, "");
  const flat = squash(joined);
  return q.split(" ").every((w) => {
    const bare = w.replace(/^ال(?=..)/, "");
    if (joined.includes(w) || joined.includes(bare)) return true;
    if (squash(w).length > 1 && flat.includes(squash(w))) return true;
    // رقم مثل 0501 234 أو مبلغ بصيغة مختلفة
    if (/\d/.test(w)) { const n = Number(w); return tight.includes(w) || (Number.isFinite(n) && hay.some((h) => Number(h) === n)); }
    return false;
  });
}
