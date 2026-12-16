import {money} from "./accounting.ts";
// الاستيراد الذكي لفاتورة فيها أكثر من سطر: تنظيف النتيجة ومطابقة المجموع.
// دوال صافية بدون اتصال، عشان تنفع للخادم والمتصفح والاختبارات.

export type ReceiptCategory = "transport" | "lodging" | "activities" | "food" | "supplies";

export interface ReceiptLine {
  title: string;
  amount: number;
  categoryKey: ReceiptCategory | null;
}

export interface ParsedReceipt {
  vendor: string | null;
  date: string | null;
  currency: string | null;
  lines: ReceiptLine[];
  /** المجموع النهائي المكتوب في الفاتورة إن وجد */
  total: number | null;
  confidence: "low" | "medium" | "high";
}

const CATS: ReceiptCategory[] = ["transport", "lodging", "activities", "food", "supplies"];


/** ينظّف ما يرجعه الذكاء الاصطناعي: يشيل الأسطر الفاضية والصفرية، ويقرّب المبالغ، وحد أقصى 40 سطر */
export function normalizeReceipt(raw: {
  vendor?: string | null;
  date?: string | null;
  currency?: string | null;
  lines?: { title?: string | null; amount?: number | null; categoryKey?: string | null }[] | null;
  total?: number | null;
  confidence?: string | null;
}): ParsedReceipt {
  const {round2}=money(raw.currency?.trim().toUpperCase()||"SAR");
  const lines: ReceiptLine[] = [];
  for (const l of raw.lines ?? []) {
    const amount = typeof l.amount === "number" && Number.isFinite(l.amount) ? round2(l.amount) : 0;
    const title = (l.title ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (amount <= 0 || !title) continue;
    const cat = CATS.includes(l.categoryKey as ReceiptCategory) ? (l.categoryKey as ReceiptCategory) : null;
    lines.push({ title, amount, categoryKey: cat });
    if (lines.length >= 40) break;
  }
  const total = typeof raw.total === "number" && Number.isFinite(raw.total) && raw.total > 0 ? round2(raw.total) : null;
  const date = raw.date && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null;
  const currency = raw.currency && /^[A-Za-z]{3}$/.test(raw.currency.trim()) ? raw.currency.trim().toUpperCase() : null;
  const confidence = raw.confidence === "high" || raw.confidence === "medium" ? raw.confidence : "low";
  return { vendor: raw.vendor?.trim() || null, date, currency, lines, total, confidence };
}

/** مجموع الأسطر المختارة */
export function linesSum(lines: { amount: number }[],currency="SAR"): number {
  const {round2}=money(currency);
  return round2(lines.reduce((s, l) => s + (Number.isFinite(l.amount) ? l.amount : 0), 0));
}

/**
 * الفرق بين مجموع الأسطر والمجموع المكتوب في الفاتورة.
 * موجب يعني الفاتورة أكثر (غالباً ضريبة أو خدمة ما انقرت كسطر).
 */
export function totalGap(lines: { amount: number }[], total: number | null,currency="SAR"): number | null {
  if (total == null) return null;
  const {fromCents,toCents}=money(currency);
  return fromCents(toCents(total)-toCents(linesSum(lines,currency)));
}
