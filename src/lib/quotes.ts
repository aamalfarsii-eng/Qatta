// عروض أسعار المقاولين: سجلات توثيق عنوانها يبدأ بـ «عرض سعر · » ثم اسم العمل.
// المدة والضمان والدفعة المقدمة والقرار أسطر داخل نص السجل (مثل أوامر التغيير)، فلا تحتاج أعمدة جديدة.

export const QUOTE_PREFIX = "عرض سعر · ";
export const QUOTE_STATES = ["قيد المقارنة", "مختار", "غير مختار"] as const;
export type QuoteState = (typeof QUOTE_STATES)[number];

const LABELS = {
  days: "مدة التنفيذ بالأيام",
  warranty: "الضمان بالأشهر",
  advance: "الدفعة المقدمة %",
  state: "قرار العرض",
} as const;
type Field = keyof typeof LABELS;
const line = (f: Field) => new RegExp(`^${LABELS[f]}[ \\t]*—[ \\t]*(.*)$\\n?`, "m");

interface Rec {
  id: string;
  kind: string;
  title: string;
  body: string;
  amount: number | null;
  phase: string | null;
  contractor?: string | null;
}

export const isQuote = (r: Pick<Rec, "kind" | "title">): boolean => r.kind === "proof" && r.title.startsWith(QUOTE_PREFIX);
export const quoteWork = (title: string): string => title.slice(QUOTE_PREFIX.length).trim();

export function quoteNumber(body: string, f: "days" | "warranty" | "advance"): number | null {
  const v = Number(body.match(line(f))?.[1].trim() || NaN);
  return Number.isFinite(v) && v >= 0 ? v : null;
}
export const quoteState = (body: string): QuoteState => QUOTE_STATES.find((s) => s === body.match(line("state"))?.[1].trim()) ?? "قيد المقارنة";

/** يكتب قيمة الحقل في سطره، وnull يزيل السطر */
export function writeQuote(body: string, f: Field, value: string | number | null): string {
  const re = line(f);
  const row = value == null || value === "" ? "" : `${LABELS[f]} — ${value}\n`;
  if (re.test(body)) return body.replace(re, () => row).trimEnd();
  return row ? (row + body).trimEnd() : body;
}

/** ملاحظات العرض دون أسطر الحقول */
export const quoteNotes = (body: string): string => rawQuoteNotes(body).trim();
/** كما كُتبت بمسافاتها، لحقل الكتابة */
export const rawQuoteNotes = (body: string): string => (Object.keys(LABELS) as Field[]).reduce((s, f) => s.replace(line(f), ""), body);
/** يستبدل الملاحظات ويحافظ على أسطر الحقول */
export function withQuoteNotes(body: string, notes: string): string {
  const rows = (Object.keys(LABELS) as Field[]).map((f) => body.match(line(f))?.[0].trimEnd()).filter(Boolean);
  return [...rows, notes].filter((x) => x !== "").join("\n");
}

const norm = (s: string) => s.toLowerCase().replace(/[أإآ]/g, "ا").replace(/[ً-ٟـ]/g, "").replace(/\s+/g, " ").trim();

/** العروض لنفس العمل والمرحلة معًا، الأقل سعرًا أولًا */
export function quoteGroups<T extends Rec>(records: T[]): { key: string; work: string; phase: string | null; offers: T[] }[] {
  const out = new Map<string, { key: string; work: string; phase: string | null; offers: T[] }>();
  for (const r of records) {
    if (!isQuote(r) || r.amount == null) continue;
    const work = quoteWork(r.title);
    const key = JSON.stringify([r.phase, norm(work)]);
    const g = out.get(key) ?? { key, work, phase: r.phase, offers: [] };
    g.offers.push(r);
    out.set(key, g);
  }
  for (const g of out.values()) g.offers.sort((a, b) => a.amount! - b.amount!);
  return [...out.values()];
}

export interface QuoteBest {
  price: number | null;
  days: number | null;
  warranty: number | null;
}
/** أفضل قيمة في كل معيار، ولا يُحدد أفضل إذا تساوت كل العروض أو كتبه عرض واحد فقط */
export function bestOf(offers: Rec[]): QuoteBest {
  const pick = (vals: (number | null)[], f: (...n: number[]) => number) => {
    const known = vals.filter((v): v is number => v != null);
    return known.length > 1 && new Set(known).size > 1 ? f(...known) : null;
  };
  return {
    price: pick(offers.map((o) => o.amount), Math.min),
    days: pick(offers.map((o) => quoteNumber(o.body, "days")), Math.min),
    warranty: pick(offers.map((o) => quoteNumber(o.body, "warranty")), Math.max),
  };
}

/** التغييرات اللازمة لاختيار عرض: يُعلَّم مختارًا والبقية غير مختارة. null = إلغاء الاختيار */
export function chooseQuote<T extends Rec>(offers: T[], winner: string | null): { offer: T; body: string }[] {
  return offers
    .map((offer) => ({ offer, body: writeQuote(offer.body, "state", winner == null ? null : offer.id === winner ? "مختار" : "غير مختار") }))
    .filter((x) => x.body !== x.offer.body);
}
