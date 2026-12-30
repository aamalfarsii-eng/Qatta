import type { EventSummary } from "../types/budget.ts";
import { isFinished, pastDate } from "./finished.ts";

/** تبويبا القائمة في كل قسم: ما نحتاجه يوميًا في الأول، وما له معاملة مختلفة في الثاني */
export type ListTab = "first" | "second";
export type ListKind = "event" | "project" | "monthly";

/**
 * المشاريع: تحت التنفيذ، أو قائمة ولها دخل.
 * الأحداث: الحالية، أو ما فات موعده وباقي حسابه.
 * المصاريف المشتركة: ما أديره، أو ما أُضفت إليه.
 */
export function listTabOf(e: EventSummary, today: string): ListTab {
  const second =
    e.type === "project" ? !!e.running
    : e.type === "monthly" ? !e.isOwner
    : !isFinished(e, today) && pastDate(e, today);
  return second ? "second" : "first";
}

/** ما اختاره المستخدم، وإلا الأول، إلا إذا كان الحالي كله في الثاني */
export function openingTab(chosen: ListTab | undefined, live: EventSummary[], today: string): ListTab {
  if (chosen) return chosen;
  return live.length > 0 && live.every((e) => listTabOf(e, today) === "second") ? "second" : "first";
}
