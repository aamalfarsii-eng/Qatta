// ============================================================
// قسم المشاريع: المراحل ← الأقسام ← المهام ← قائمة التحقق، والفريق بأدواره
// ============================================================

/** حالة المرحلة أو المهمة. «review» = أنهاها المنفّذ وتنتظر اعتماد المشرف */
export type WorkStatus = "pending" | "active" | "review" | "done" | "paused";

export type ProjectRole = "owner" | "manager" | "supervisor" | "contractor" | "worker" | "viewer";

export interface ProjectSection {
  id: string;
  title: string;
}

export interface ChecklistStep {
  id: string;
  title: string;
  done: boolean;
}

export interface ProjectTask {
  id: string;
  eventId: string;
  phaseId: string | null;
  sectionId: string | null;
  title: string;
  status: WorkStatus;
  /** سبب التوقف عند اختيار «متوقفة» */
  pauseReason: string | null;
  /** المسؤول: معرّف المشارك */
  assigneeId: string | null;
  startDate: string | null;
  dueDate: string | null;
  doneAt: string | null;
  /** من اعتمد الإنهاء (الاسم) */
  approvedBy: string | null;
  checklist: ChecklistStep[];
  notes: string | null;
  sort: number;
  createdAt: string;
  updatedAt: string;
}

/** مهمة في «مهامي» مع اسم مشروعها */
export interface MyTask {
  task: ProjectTask;
  eventId: string;
  eventName: string;
}
