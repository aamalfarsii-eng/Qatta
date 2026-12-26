// البنود التي أضافها مساعد التخطيط أو مساعد السفر: من أين جاءت، وأيها يمكن إلغاؤه بأمان

import type { EventBundle, ExpenseItem } from "../types/budget.ts";

export const PLANNER_NOTE = "مقترح من مساعد التخطيط";
export const TRAVEL_NOTE = "من مساعد السفر";

export const isSuggested = (i: Pick<ExpenseItem, "notes">): boolean => !!i.notes && (i.notes.startsWith(PLANNER_NOTE) || i.notes.startsWith(TRAVEL_NOTE));

export const suggestedItems = (b: EventBundle): ExpenseItem[] => b.items.filter(isSuggested);

/** يُلغى ما بقي مجرد خطة فقط: ما حُجز أو دُفع منه شيء أو ارتبط بحجز يبقى */
export function canCancelSuggested(b: EventBundle, i: ExpenseItem): boolean {
  return isSuggested(i) && i.status === "planned" && i.actualAmount == null && !i.payers?.length && !i.contractId && !(b.event.bookings ?? []).some((x) => x.itemId === i.id);
}

/** يزيل البنود المطلوبة التي يصح إلغاؤها، ولا يلمس غيرها */
export function cancelSuggested(b: EventBundle, ids: string[]): { bundle: EventBundle; removed: number } {
  const want = new Set(ids);
  const items = b.items.filter((i) => !(want.has(i.id) && canCancelSuggested(b, i)));
  return { bundle: { ...b, items }, removed: b.items.length - items.length };
}
