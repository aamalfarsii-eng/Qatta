// الاستلام والعيوب: كل ملاحظة عيب مهمة في المشروع (عنوانها يبدأ بـ «عيب · »)، فترث المسؤول والموعد
// ودورة الاعتماد الموجودة: مفتوح ← أُصلح (بانتظار الاعتماد) ← مُعتمد. ولا تحتاج جدولًا جديدًا.
import type { ProjectPhase } from "../types/budget.ts";
import type { ChecklistStep, ProjectTask } from "../types/project.ts";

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
  const head = ["#", "الملاحظة", "المرحلة", "المسؤول", "الموعد", "الحالة", "المعتمِد", "صور قبل/بعد"];
  const rows = sortSnags(tasks, today).map((t, i) => [
    i + 1,
    snagTitle(t) + (t.notes ? " — " + t.notes : ""),
    phases.find((p) => p.id === t.phaseId)?.title ?? "—",
    (t.assigneeId && names[t.assigneeId]) || "—",
    t.dueDate ?? "—",
    snagStateLabel(snagState(t)),
    t.approvedBy ?? "",
    (() => { const p = snagPhotos(t); return p.length ? `${p.filter((x) => x.stage === "before").length}/${p.filter((x) => x.stage === "after").length}` : ""; })(),
  ]);
  return { head, rows };
}

// صور قبل وبعد لكل ملاحظة: تُحفظ في قائمة التحقق نفسها بمعرّف يبدأ بـ «photo:» فلا تحتاج عمودًا جديدًا،
// وتُستبعد من خطوات المهمة وعدّادها في كل مكان.
export type SnagPhotoStage = "before" | "after";
/** الحد لكل مرحلة: حتى 6 صور قبل و6 صور بعد للملاحظة الواحدة */
export const MAX_SNAG_PHOTOS = 6;
const PHOTO = "photo:";
export const isPhotoStep = (s: ChecklistStep) => s.id.startsWith(PHOTO);
export const taskSteps = (t: Pick<ProjectTask, "checklist">) => t.checklist.filter((s) => !isPhotoStep(s));
export function snagPhotos(t: Pick<ProjectTask, "checklist">): { id: string; stage: SnagPhotoStage; path: string }[] {
  return t.checklist.filter(isPhotoStep).map((s) => ({ id: s.id, stage: s.id.startsWith(PHOTO + "after:") ? "after" : "before", path: s.title }));
}
export function addSnagPhoto(t: ProjectTask, stage: SnagPhotoStage, path: string, id: string = crypto.randomUUID()): ProjectTask {
  if (snagPhotos(t).filter((p) => p.stage === stage).length >= MAX_SNAG_PHOTOS) return t;
  return { ...t, checklist: [...t.checklist, { id: `${PHOTO}${stage}:${id}`, title: path, done: true }] };
}
/** كم صورة باقية يمكن إضافتها لهذه المرحلة */
export const snagPhotoRoom = (t: Pick<ProjectTask, "checklist">, stage: SnagPhotoStage) => Math.max(0, MAX_SNAG_PHOTOS - snagPhotos(t).filter((p) => p.stage === stage).length);
export const removeSnagPhoto = (t: ProjectTask, id: string): ProjectTask => ({ ...t, checklist: t.checklist.filter((s) => s.id !== id) });
