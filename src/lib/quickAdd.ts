import type { BudgetEvent } from "../types/budget.ts";
import { toLatinDigits } from "./phone.ts";

/** ما بدأه المستخدم من زر + في الصفحة الرئيسية، ويكمله داخل الحدث بعد فتحه */
export type EntryIntent = "paid" | "planned" | "refund";
export type QuickStart = { eventId: string } & ({ kind: "manual"; amount: number | null; title?: string; intent?: EntryIntent } | { kind: "paste"; text: string } | { kind: "bills"; files?: File[] });

let waiting: QuickStart | null = null;
export const startQuickAdd = (q: QuickStart): void => void (waiting = q);
/** يؤخذ مرة واحدة، ومن الحدث المقصود فقط */
export function takeQuickAdd(eventId: string): QuickStart | null {
  const q = waiting;
  waiting = null;
  return q?.eventId === eventId ? q : null;
}

/** ضغطة على لوحة الأرقام: أرقام ونقطة واحدة ومنزلتان (ثلاث للعملات التي تحتاجها)، وبلا أصفار زائدة في البداية */
export function padPress(value: string, typed: string): string {
  const next = toLatinDigits(value + typed).replace(/٫/g, ".").replace(/[^\d.]/g, "");
  const [whole, ...rest] = next.split(".");
  const int = whole.replace(/^0+(?=\d)/, "").slice(0, 9);
  return rest.length ? `${int || "0"}.${rest.join("").slice(0, 3)}` : int;
}

export const padAmount = (value: string): number | null => {
  const n = Number(value);
  return value && Number.isFinite(n) && n > 0 ? n : null;
};

/** مبلغ اللوحة كبداية لنموذج البند: مدفوع إذا بدأ الحدث أو كان مشروعًا قائمًا، ومخطط قبل بدايته، كما يفترض النموذج نفسه */
export function amountDraft(event: Pick<BudgetEvent, "startDate">, amount: number | null, today: string, running = false) {
  if (!amount) return {};
  return running || !event.startDate || event.startDate <= today
    ? { plannedAmount: amount, actualAmount: amount, status: "paid" as const }
    : { plannedAmount: amount, status: "planned" as const };
}

/** زر الإضافة يحمل اختيار المستخدم حتى قبل بدء الرحلة. يبقى افتراض التاريخ لبقية مسارات التخطيط. */
export function explicitDraft(amount: number | null, intent: EntryIntent) {
  if (intent === "planned") return { plannedAmount: amount ?? undefined, status: "planned" as const };
  const refund = intent === "refund";
  return {
    plannedAmount: refund ? 0 : amount ?? undefined, actualAmount: amount == null ? null : refund ? -amount : amount,
    status: "paid" as const, refundIntent: refund,
  };
}

/** نص الحافظة إن سمح المتصفح بقراءتها، وإلا نص فارغ ويلصق المستخدم بنفسه */
export async function clipboardText(): Promise<string> {
  try {
    return (await navigator.clipboard.readText()).slice(0, 4000);
  } catch {
    return "";
  }
}
