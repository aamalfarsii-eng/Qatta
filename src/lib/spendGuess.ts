/** كلمات تدل على قسم المصروف، عشان الصرف يروح لقسمه لحاله من زر + */
const SPEND_HINTS: [RegExp, RegExp][] = [
  [/مقاضي|بقال|سوبر|ماركت|هايبر|بنده|بندة|بن داود|المزرعة|نستو|banda|bindawood|nesto|hyper|farm|التميمي|الدانوب|العثيم|كارفور|لولو|نستو|خضار|لحم|groc|panda|carrefour|lulu|danube|tamimi|othaim/i, /مقاضي|بقال|سوبر|groc/i],
  [/بنزين|وقود|محطة|ساسكو|الدريس|بترومين|نفط|fuel|naft|petrol|gas|sasco|aldrees|petromin/i, /بنزين|وقود|fuel|petrol/i],
  [/مطعم|مطاعم|قهوة|كوفي|كافيه|كافي|ستاربكس|جاهز|هنقر|مرسول|كيتا|عشاء|غداء|فطور|coffee|cafe|starbucks|jahez|hunger|restaurant/i, /مطعم|مطاعم|قهوة|كوفي|أكل|اكل|coffee|food|restaurant/i],
  [/صيدلي|دواء|علاج|مستشفى|عيادة|النهدي|الدواء|pharma|clinic/i, /صيدلي|دواء|علاج|صحة|pharma|health/i],
  [/ملابس|لبس|جزم|حذاء|أزياء|ازياء|cloth|shoe/i, /ملابس|لبس|cloth/i],
];
const flat = (v: string) => v.trim().toLowerCase().replace(/[أإآ]/g, "ا").replace(/ى/g, "ي");
const norm = (v: string) => flat(v).replace(/^ال/, "").replace(/[ةه]$/, "");

/** أقرب بند للوصف: اسم البند داخل الوصف أو العكس، ثم كلمات الأقسام المعروفة */
export function guessLine<T extends { title: string }>(desc: string, lines: T[]): T | null {
  const d = flat(desc);
  if (!d) return null;
  const words = d.split(/\s+/).map(norm).filter((w) => w.length > 2);
  const direct = lines.find((l) => { const t = flat(l.title); return d.includes(t) || (d.length > 2 && t.includes(d)) || words.some((w) => norm(t).includes(w) || t.split(/\s+/).map(norm).includes(w)); });
  if (direct) return direct;
  for (const [said, title] of SPEND_HINTS) if (said.test(d)) { const hit = lines.find((l) => title.test(l.title) || said.test(l.title)); if (hit) return hit; }
  return null;
}
