// الاستلام والعيوب: كل ملاحظة عيب مهمة في المشروع (عنوانها يبدأ بـ «عيب · »)، فترث المسؤول والموعد
// ودورة الاعتماد الموجودة: مفتوح ← أُصلح (بانتظار الاعتماد) ← مُعتمد. ولا تحتاج جدولًا جديدًا.
import type { ProjectPhase } from "../types/budget.ts";
import type { ProjectTask } from "../types/project.ts";

export const SNAG_PREFIX = "عيب · ";
export type SnagState = "open" | "fixed" | "closed";

export const isSnag = (t: ProjectTask) => t.title.startsWith(SNAG_PREFIX);
export const snagTitle = (t: ProjectTask) => t.title.slice(SNAG_PREFIX.length);
export function snagState(t: ProjectTask): SnagState {
  return t.status === "done" ? "closed" : t.status === "review" ? "fixed" : "open";
}

export function snagSummary(tasks: ProjectTask[], today: string) {
  const list = tasks.filter(isSnag);
  const open = list.filter((t) => snagState(t) === "open");
  return {
    total: list.length,
    open: open.length,
    fixed: list.filter((t) => snagState(t) === "fixed").length,
    closed: list.filter((t) => snagState(t) === "closed").length,
    late: open.filter((t) => !!t.dueDate && t.dueDate < today).length,
    /** الاستلام النهائي ممكن عندما تُعتمد كل الملاحظات */
    readyForHandover: list.length > 0 && list.every((t) => snagState(t) === "closed"),
  };
}

/** ترتيب العرض: المفتوح المتأخر أولًا، ثم المفتوح، ثم بانتظار الاعتماد، ثم المعتمد */
export function sortSnags(tasks: ProjectTask[], today: string): ProjectTask[] {
  const rank = (t: ProjectTask) => {
    const s = snagState(t);
    return s === "open" ? (t.dueDate && t.dueDate < today ? 0 : 1) : s === "fixed" ? 2 : 3;
  };
  return tasks.filter(isSnag).sort((a, b) => rank(a) - rank(b) || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.sort - b.sort);
}

const STATE_LABEL: Record<SnagState, string> = { open: "مفتوح", fixed: "أُصلح، بانتظار الاعتماد", closed: "معتمد" };
export const snagStateLabel = (s: SnagState) => STATE_LABEL[s];

/** جدول محضر الاستلام */
export function snagReport(tasks: ProjectTask[], phases: ProjectPhase[], names: Record<string, string>, today: string) {
  const head = ["#", "الملاحظة", "المرحلة", "المسؤول", "الموعد", "الحالة", "المعتمِد"];
  const rows = sortSnags(tasks, today).map((t, i) => [
    i + 1,
    snagTitle(t) + (t.notes ? " — " + t.notes : ""),
    phases.find((p) => p.id === t.phaseId)?.title ?? "—",
    (t.assigneeId && names[t.assigneeId]) || "—",
    t.dueDate ?? "—",
    snagStateLabel(snagState(t)),
    t.approvedBy ?? "",
  ]);
  return { head, rows };
}
