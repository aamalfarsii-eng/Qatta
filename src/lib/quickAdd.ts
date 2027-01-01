import type { BudgetEvent } from "../types/budget.ts";
import { toLatinDigits } from "./phone.ts";

/** ما بدأه المستخدم من زر + في الصفحة الرئيسية، ويكمله داخل الحدث بعد فتحه */
export type QuickStart = { eventId: string } & ({ kind: "manual"; amount: number | null; title?: string } | { kind: "income"; amount: number | null; title?: string } | { kind: "paste"; text: string } | { kind: "bills"; files?: File[] });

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

/** مصروف من زر +: مدفوع من أوله ويدخل في القسمة، حتى قبل موعد الرحلة. البند المخطط خيار منفصل في النموذج */
export function amountDraft(_event: Pick<BudgetEvent, "startDate">, amount: number | null, _today: string, _running = false) {
  if (!amount) return { status: "paid" as const };
  return { plannedAmount: amount, actualAmount: amount, status: "paid" as const };
}

/** نص الحافظة إن سمح المتصفح بقراءتها، وإلا نص فارغ ويلصق المستخدم بنفسه */
export async function clipboardText(): Promise<string> {
  try {
    return (await navigator.clipboard.readText()).slice(0, 4000);
  } catch {
    return "";
  }
}
