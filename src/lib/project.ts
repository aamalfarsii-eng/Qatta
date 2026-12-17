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
  /** share: نسبة تقريبية من ميزانية المشروع تُقترح للمرحلة عند تطبيق القالب */
  phases: { title: string; sections?: string[]; share?: number }[];
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: "build",
    name: "بناء ومقاولات",
    hint: "من الفكرة حتى الضمان",
    phases: [
      { title: "الفكرة والدراسة", sections: ["الميزانية", "دراسة الأرض"], share: 2 },
      { title: "التصميم والتراخيص", sections: ["المخططات", "رخصة البناء"], share: 5 },
      { title: "الترسية والتعاقد", sections: ["عروض الأسعار", "العقود"], share: 1 },
      { title: "الهيكل الإنشائي", sections: ["الحفر والأساسات", "الخرسانة", "البلوك"], share: 35 },
      { title: "التمديدات", sections: ["الكهرباء", "السباكة", "التكييف"], share: 20 },
      { title: "التشطيب", sections: ["اللياسة", "البلاط", "الدهان", "الأبواب والنوافذ"], share: 30 },
      { title: "الاستلام والتسليم", sections: ["الفحص", "الملاحظات"], share: 2 },
      { title: "التشغيل والضمان", sections: ["الضمانات", "الصيانة"], share: 5 },
    ],
  },
  {
    id: "renovate",
    name: "ترميم وتشطيب",
    hint: "غرفة أو شقة أو بيت",
    phases: [
      { title: "المعاينة", share: 3 },
      { title: "التصميم", share: 7 },
      { title: "شراء المواد", sections: ["البلاط", "الدهانات", "الإضاءة"], share: 45 },
      { title: "التنفيذ", sections: ["الكهرباء", "السباكة", "الدهان"], share: 40 },
      { title: "التسليم", share: 5 },
    ],
  },
  {
    id: "store",
    name: "متجر أو مشروع تجاري",
    hint: "من الفكرة حتى التشغيل",
    phases: [
      { title: "الفكرة", share: 3 },
      { title: "التجهيز والتراخيص", sections: ["السجل التجاري", "الموقع"], share: 25 },
      { title: "المنتجات", sections: ["الموردون", "التسعير"], share: 40 },
      { title: "التسويق", sections: ["الهوية", "الإعلانات"], share: 20 },
      { title: "الإطلاق", share: 7 },
      { title: "التشغيل", share: 5 },
    ],
  },
  {
    id: "event",
    name: "فعالية كبيرة",
    hint: "مؤتمر أو حفل أو معرض",
    phases: [
      { title: "التخطيط", share: 5 },
      { title: "الحجوزات والموردين", sections: ["المكان", "الضيافة", "الصوت والإضاءة"], share: 60 },
      { title: "التجهيز", share: 20 },
      { title: "يوم الفعالية", share: 12 },
      { title: "الإقفال", share: 3 },
    ],
  },
  {
    id: "digital",
    name: "مشروع رقمي",
    hint: "تطبيق أو موقع",
    phases: [
      { title: "التخطيط", share: 8 },
      { title: "التصميم", sections: ["تجربة المستخدم", "الواجهات"], share: 17 },
      { title: "التطوير", sections: ["الواجهة", "الخادم"], share: 50 },
      { title: "الاختبار", share: 12 },
      { title: "الإطلاق", share: 5 },
      { title: "الدعم", share: 8 },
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

/**
 * يضيف مراحل القالب بعد الموجود، ويتجاهل المراحل الموجودة بنفس الاسم.
 * إذا للمشروع ميزانية كلية، تُقترح ميزانية لكل مرحلة جديدة حسب نسبتها في القالب
 * (من الجزء غير المخصص لمراحل سابقة)، ويُضبط الفرق في أكبر مرحلة حتى يطابق المجموع.
 */
export function applyTemplate(event: BudgetEvent, template: ProjectTemplate): BudgetEvent {
  const existing = event.phases ?? [];
  const fresh = templatePhases(template);
  const keep = fresh.map((p, i) => ({ p, share: template.phases[i].share ?? 0 })).filter(({ p }) => !existing.some((e) => e.title === p.title));
  const used = existing.reduce((s, p) => s + (p.budget ?? 0), 0);
  const pool = event.budgetMode === "top_down" ? Math.max(0, (event.totalBudget || 0) - used) : 0;
  const total = keep.reduce((s, k) => s + k.share, 0);
  if (pool > 0 && total > 0) {
    let given = 0;
    for (const k of keep) {
      k.p.budget = Math.round((pool * k.share) / total);
      given += k.p.budget;
    }
    const big = keep.reduce((a, b) => (b.share > a.share ? b : a), keep[0]);
    big.p.budget = (big.p.budget ?? 0) + (Math.round(pool) - given);
  }
  return { ...event, phases: [...existing, ...keep.map((k) => k.p)] };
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

