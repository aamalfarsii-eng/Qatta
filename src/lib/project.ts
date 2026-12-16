// منطق قسم المشاريع: التقدم، الأدوار والصلاحيات، القوالب، و«مهامي»
import type { BudgetEvent, EventBundle, Participant, Profile, ProjectPhase } from "../types/budget.ts";
import type { ChecklistStep, MyTask, ProjectRole, ProjectSection, ProjectTask, WorkStatus } from "../types/project.ts";
import { uuid } from "./ids.ts";

export const WORK_STATUS: Record<WorkStatus, string> = {
  pending: "لم تبدأ",
  active: "تحت الإجراء",
  review: "بانتظار الاعتماد",
  done: "انتهت",
  paused: "متوقفة",
};

export const PHASE_STATUSES: ProjectPhase["status"][] = ["pending", "active", "done", "paused"];
export const TASK_STATUSES: WorkStatus[] = ["pending", "active", "review", "done", "paused"];

export const ROLE_LABELS: Record<ProjectRole, string> = {
  owner: "المالك",
  manager: "مدير المشروع",
  supervisor: "مشرف",
  contractor: "مقاول أو مورد",
  worker: "عامل",
  viewer: "مستشار أو مشاهد",
};

export const ROLE_HINTS: Record<ProjectRole, string> = {
  owner: "كل شيء، والميزانية، وحذف المشروع",
  manager: "كل شيء عدا الحذف",
  supervisor: "يضيف المهام ويعتمد إنهاءها",
  contractor: "مهامه فقط، ويحدّث حالتها",
  worker: "مهامه فقط",
  viewer: "يشاهد فقط",
};

export const ASSIGNABLE_ROLES: ProjectRole[] = ["manager", "supervisor", "contractor", "worker", "viewer"];

const dayFormat = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Riyadh"});
export const today = (): string => dayFormat.format(new Date());

// ---------- الأدوار ----------

export function isMe(p: Participant, profile: Profile): boolean {
  return p.profileId ? p.profileId === profile.id : (!!p.phoneNormalized && p.phoneNormalized === profile.phoneNormalized);
}

/** دور المستخدم في المشروع. المشارك بلا دور للمشاهدة فقط */
export function myRole(bundle: EventBundle, profile: Profile): ProjectRole {
  if (bundle.event.ownerId === profile.id) return "owner";
  const me = bundle.participants.find((p) => isMe(p, profile));
  if (!me) return "viewer";
  return me.access==="view"?"viewer":me.projectRole ?? "viewer";
}

export function roleOf(bundle: EventBundle, participant: Participant): ProjectRole {
  if (participant.profileId && participant.profileId === bundle.event.ownerId) return "owner";
  return participant.access==="view"?"viewer":participant.projectRole ?? "viewer";
}

/** يضيف ويحذف ويُسند المراحل والأقسام والمهام */
export const canManage = (role: ProjectRole): boolean => role === "owner" || role === "manager" || role === "supervisor";
/** يعتمد إنهاء المهام */
export const canApprove = canManage;
/** الميزانية والأدوار */
export const canLead = (role: ProjectRole): boolean => role === "owner" || role === "manager";
/** يرى كل المهام (المقاول والعامل يرون مهامهم فقط) */
export const seesAll = (role: ProjectRole): boolean => role !== "contractor" && role !== "worker";

export function canEditTask(role: ProjectRole, task: ProjectTask, myIds: string[]): boolean {
  if (role === "viewer") return false;
  if (canManage(role)) return true;
  if (task.status==="done") return false;
  return !!task.assigneeId && myIds.includes(task.assigneeId);
}

export function myParticipantIds(bundle: EventBundle, profile: Profile): string[] {
  return bundle.participants.filter((p) => isMe(p, profile)).map((p) => p.id);
}

/** المهام الظاهرة حسب الدور */
export function visibleTasks(bundle: EventBundle, profile: Profile): ProjectTask[] {
  const role = myRole(bundle, profile);
  const tasks = bundle.tasks ?? [];
  if (seesAll(role)) return tasks;
  const ids = myParticipantIds(bundle, profile);
  return tasks.filter((t) => !!t.assigneeId && ids.includes(t.assigneeId));
}

// ---------- الحالات ----------

/** إنهاء مهمة: المشرف فما فوق ينهيها مباشرة، والمنفّذ يرسلها للاعتماد */
export function finishTask(task: ProjectTask, role: ProjectRole, actorName: string, now = new Date().toISOString()): ProjectTask {
  if (canApprove(role)) return { ...task, status: "done", doneAt: now, approvedBy: actorName, pauseReason: null, updatedAt: now };
  return { ...task, status: "review", pauseReason: null, updatedAt: now };
}

export function setTaskStatus(task: ProjectTask, status: WorkStatus, role: ProjectRole, actorName: string, now = new Date().toISOString()): ProjectTask {
  if (status === "done") return finishTask(task, role, actorName, now);
  return {
    ...task,
    status,
    pauseReason: status === "paused" ? task.pauseReason : null,
    doneAt: null,
    approvedBy: null,
    updatedAt: now,
  };
}

export function isOverdue(task: ProjectTask, day = today()): boolean {
  return !!task.dueDate && task.dueDate < day && task.status !== "review" && task.status !== "done";
}

// ---------- التقدم ----------

export function tasksOfPhase(tasks: ProjectTask[], phaseId: string): ProjectTask[] {
  return tasks.filter((t) => t.phaseId === phaseId);
}

/** نسبة الإنجاز من 0 إلى 1: من المهام المنتهية، وإن لم توجد مهام فمن حالة المرحلة */
export function phaseProgress(phase: ProjectPhase, tasks: ProjectTask[]): number {
  const own = tasksOfPhase(tasks, phase.id);
  if (!own.length) return phase.status === "done" ? 1 : 0;
  return own.filter((t) => t.status === "done").length / own.length;
}

export function projectProgress(phases: ProjectPhase[], tasks: ProjectTask[]): number {
  const ids=new Set(phases.map(p=>p.id));
  const unassigned=tasks.filter(t=>!t.phaseId||!ids.has(t.phaseId));
  const units=phases.map(p=>({weight:Math.max(1,p.progressWeight||1),value:phaseProgress(p,tasks)}));
  if(unassigned.length)units.push({weight:1,value:unassigned.filter(t=>t.status==="done").length/unassigned.length});
  return units.reduce((s,u)=>s+u.value*u.weight,0)/(units.reduce((s,u)=>s+u.weight,0)||1);
}

/** الأيام المتبقية حتى تاريخ النهاية (سالب = متأخر). null بلا تاريخ */
export function daysLeft(endDate: string | null | undefined, day = today()): number | null {
  if (!endDate) return null;
  const ms = Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export interface ProjectAlert {
  kind: "overdue" | "review" | "paused";
  text: string;
  taskId?: string;
  phaseId?: string;
}

export function projectAlerts(phases: ProjectPhase[], tasks: ProjectTask[], day = today()): ProjectAlert[] {
  const alerts: ProjectAlert[] = [];
  for (const t of tasks) {
    if (t.status!=="review"&&isOverdue(t, day)) alerts.push({ kind: "overdue", text: `«${t.title}» تأخرت عن موعدها`, taskId: t.id });
    if (t.status === "review") alerts.push({ kind: "review", text: `«${t.title}» تنتظر الاعتماد`, taskId: t.id });
  }
  for (const p of phases) {
    if (p.status === "paused") alerts.push({ kind: "paused", text: `مرحلة «${p.title}» متوقفة${p.pauseReason ? `: ${p.pauseReason}` : ""}`, phaseId: p.id });
  }
  return alerts;
}

// ---------- إنشاء وتعديل ----------

export function newTask(eventId: string, data: Partial<ProjectTask> & { title: string }, sort = 0): ProjectTask {
  const now = new Date().toISOString();
  return {
    id: uuid(),
    eventId,
    phaseId: null,
    sectionId: null,
    status: "pending",
    pauseReason: null,
    assigneeId: null,
    startDate: null,
    dueDate: null,
    doneAt: null,
    approvedBy: null,
    checklist: [],
    notes: null,
    sort,
    createdAt: now,
    updatedAt: now,
    ...data,
  };
}

export const newStep = (title: string): ChecklistStep => ({ id: uuid(), title, done: false });

export function nextSort(tasks: ProjectTask[]): number {
  return tasks.reduce((m, t) => Math.max(m, t.sort), 0) + 1;
}

/** حذف مرحلة: مهامها تبقى بلا مرحلة، ومصاريفها كذلك */
export function removePhase(bundle: EventBundle, phaseId: string): EventBundle {
  return {
    ...bundle,
    event: { ...bundle.event, phases: (bundle.event.phases ?? []).filter((p) => p.id !== phaseId) },
    items: bundle.items.map((i) => (i.phaseId === phaseId ? { ...i, phaseId: null } : i)),
    tasks: (bundle.tasks ?? []).map((t) => (t.phaseId === phaseId ? { ...t, phaseId: null, sectionId: null } : t)),
  };
}

export function sortedPhases(phases: ProjectPhase[], order: "asc" | "desc"): ProjectPhase[] {
  return order === "asc" ? phases : [...phases].reverse();
}

// ---------- القوالب ----------

export interface ProjectTemplate {
  id: string;
  name: string;
  hint: string;
  phases: { title: string; sections?: string[] }[];
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: "build",
    name: "بناء ومقاولات",
    hint: "من الفكرة حتى الضمان",
    phases: [
      { title: "الفكرة والدراسة", sections: ["الميزانية", "دراسة الأرض"] },
      { title: "التصميم والتراخيص", sections: ["المخططات", "رخصة البناء"] },
      { title: "الترسية والتعاقد", sections: ["عروض الأسعار", "العقود"] },
      { title: "الهيكل الإنشائي", sections: ["الحفر والأساسات", "الخرسانة", "البلوك"] },
      { title: "التمديدات", sections: ["الكهرباء", "السباكة", "التكييف"] },
      { title: "التشطيب", sections: ["اللياسة", "البلاط", "الدهان", "الأبواب والنوافذ"] },
      { title: "الاستلام والتسليم", sections: ["الفحص", "الملاحظات"] },
      { title: "التشغيل والضمان", sections: ["الضمانات", "الصيانة"] },
    ],
  },
  {
    id: "renovate",
    name: "ترميم وتشطيب",
    hint: "غرفة أو شقة أو بيت",
    phases: [
      { title: "المعاينة" },
      { title: "التصميم" },
      { title: "شراء المواد", sections: ["البلاط", "الدهانات", "الإضاءة"] },
      { title: "التنفيذ", sections: ["الكهرباء", "السباكة", "الدهان"] },
      { title: "التسليم" },
    ],
  },
  {
    id: "store",
    name: "متجر أو مشروع تجاري",
    hint: "من الفكرة حتى التشغيل",
    phases: [
      { title: "الفكرة" },
      { title: "التجهيز والتراخيص", sections: ["السجل التجاري", "الموقع"] },
      { title: "المنتجات", sections: ["الموردون", "التسعير"] },
      { title: "التسويق", sections: ["الهوية", "الإعلانات"] },
      { title: "الإطلاق" },
      { title: "التشغيل" },
    ],
  },
  {
    id: "event",
    name: "فعالية كبيرة",
    hint: "مؤتمر أو حفل أو معرض",
    phases: [
      { title: "التخطيط" },
      { title: "الحجوزات والموردين", sections: ["المكان", "الضيافة", "الصوت والإضاءة"] },
      { title: "التجهيز" },
      { title: "يوم الفعالية" },
      { title: "الإقفال" },
    ],
  },
  {
    id: "digital",
    name: "مشروع رقمي",
    hint: "تطبيق أو موقع",
    phases: [
      { title: "التخطيط" },
      { title: "التصميم", sections: ["تجربة المستخدم", "الواجهات"] },
      { title: "التطوير", sections: ["الواجهة", "الخادم"] },
      { title: "الاختبار" },
      { title: "الإطلاق" },
      { title: "الدعم" },
    ],
  },
];

export function templatePhases(template: ProjectTemplate): ProjectPhase[] {
  return template.phases.map((p) => ({
    id: uuid(),
    title: p.title,
    status: "pending",
    sections: (p.sections ?? []).map((title): ProjectSection => ({ id: uuid(), title })),
  }));
}

/** يضيف مراحل القالب بعد الموجود، ويتجاهل المراحل الموجودة بنفس الاسم */
export function applyTemplate(event: BudgetEvent, template: ProjectTemplate): BudgetEvent {
  const existing = event.phases ?? [];
  const added = templatePhases(template).filter((p) => !existing.some((e) => e.title === p.title));
  return { ...event, phases: [...existing, ...added] };
}

// ---------- مهامي ----------

/** مهامي من عدة مشاريع: غير المنتهية أولاً، المتأخرة ثم الأقرب موعداً */
export function sortMyTasks(list: MyTask[], day = today()): MyTask[] {
  const rank = (t: ProjectTask) => (t.status === "done" ? 3 : isOverdue(t, day) ? 0 : t.status === "review" ? 2 : 1);
  return [...list].sort((a, b) => rank(a.task) - rank(b.task) || (a.task.dueDate ?? "9999").localeCompare(b.task.dueDate ?? "9999"));
}

export function myTasksFromBundles(bundles: EventBundle[], profile: Profile): MyTask[] {
  const out: MyTask[] = [];
  for (const b of bundles) {
    if (b.event.type !== "project") continue;
    const ids = myParticipantIds(b, profile);
    for (const t of b.tasks ?? []) if (t.assigneeId && ids.includes(t.assigneeId)) out.push({ task: t, eventId: b.event.id, eventName: b.event.name });
  }
  return sortMyTasks(out);
}

