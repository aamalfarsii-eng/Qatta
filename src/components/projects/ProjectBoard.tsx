"use client";
import { Snags } from "./Snags";
import { isPhotoStep, taskSteps } from "@/lib/snags";
import { photoStore } from "@/lib/photoStore";
import { Mascot } from "@/components/art/Mascot";
import { ask, tell } from "@/lib/dialog";

// لوحة المشروع: دائرة الإنجاز، المراحل كدوائر متصلة، الأقسام والمهام، والفريق بأدواره
import {ProjectOverview,type PaymentAction} from "./ProjectOverview";
import { useRef, useMemo, useState, type ReactNode } from "react";
import type { EventBundle, Participant, Profile, ProjectPhase } from "@/types/budget";
import type { ProjectRole, ProjectSection, ProjectTask, WorkStatus } from "@/types/project";
import type { StorageAdapter } from "@/lib/storage";
import { computeTotals, itemActualBase, itemPlannedBase } from "@/lib/accounting";
import { formatDate, formatMoney } from "@/lib/format";
import { uuid } from "@/lib/ids";
import { projectHealth, projectReport } from "@/lib/projectReport";
import {
  ASSIGNABLE_ROLES,
  PHASE_STATUSES,
  PROJECT_TEMPLATES,
  ROLE_HINTS,
  ROLE_LABELS,
  TASK_STATUSES,
  WORK_STATUS,
  applyTemplate,
  canEditTask,
  canLead,
  canManage,
  daysLeft,
  finishTask,
  isOverdue,
  myParticipantIds,
  myRole,
  newStep,
  newTask,
  nextSort,
  phaseProgress,
  projectAlerts,
  projectProgress,
  removePhase,
  roleOf,
  seesAll,
  setTaskStatus,
  sortedPhases,
  visibleTasks,
} from "@/lib/project";
import { AmountInput, Badge, Button, Card, Field, Select, Sheet, TextInput, cx } from "../ui";
import { Icon } from "../Icon";

const RING: Record<WorkStatus, string> = {
  pending: "var(--color-ink-300, #b7c0cc)",
  active: "var(--color-teal-700)",
  review: "var(--color-saffron-500)",
  done: "var(--color-save-600)",
  paused: "var(--color-over-600)",
};

const TONE: Record<WorkStatus, "neutral" | "teal" | "saffron" | "save" | "over"> = {
  pending: "neutral",
  active: "teal",
  review: "saffron",
  done: "save",
  paused: "over",
};

function Ring({ value, size, stroke, color, children }: { value: number; size: number; stroke: number; color: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.09} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${Math.max(0.001, value) * c} ${c}`}
          className="bar-fill"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-center">{children}</span>
    </span>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}٪`;
/** تاريخ بعد عدد أيام، بصيغة YYYY-MM-DD */
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

export function ProjectBoard({ paymentAction,taskFocus,onTaskSaved,
  bundle,
  profile,
  storage,
  onChange,
  notify,
}: {
  paymentAction?:PaymentAction;
  taskFocus?:string;
  onTaskSaved:(task:ProjectTask,deleted:boolean)=>void;
  bundle: EventBundle;
  profile: Profile;
  storage: StorageAdapter;
  onChange: (b: EventBundle) => void;
  notify: (msg: string) => void;
}) {
  const { event } = bundle;
  const phases = event.phases ?? [];
  const tasks = bundle.tasks ?? [];
  const role = myRole(bundle, profile);
  const manage = canManage(role);
  const lead = canLead(role);
  const all = seesAll(role);
  const mine = myParticipantIds(bundle, profile);
  const shown = visibleTasks(bundle, profile);
  const [order, setOrder] = useState<"asc" | "desc">("asc");
  const [expanded,setExpanded]=useState(false);
  const [picked, setPicked] = useState<string | null>(shown.find(t=>t.id===taskFocus)?.phaseId??null);
  const [editing, setEditing] = useState<string | null>(taskFocus??null);
  const [newPhase, setNewPhase] = useState("");
  // التبويبات: 0 المتابعة، 1 المراحل، 2 الدفعات، 3 الجهات. المشروع الفاضي يبدأ بالمراحل عشان يختار قالب
  const [tab, setTab] = useState(phases.length ? 0 : 1);
  const selected = phases.find((p) => p.id === picked) ?? null;
  const report = useMemo(() => projectReport(bundle), [bundle]);
  const totals = computeTotals(bundle);
  const progress = projectProgress(phases, tasks);
  // استهلاك الميزانية منفصل عن الإنجاز: نسبة المدفوع من الميزانية شاملة الاحتياطي
  const used = totals.plannedWithContingency > 0 ? totals.actualTotal / totals.plannedWithContingency : 0;
  // أول ما يحتاج المستخدم يشوفه: الدفعات خلال أسبوعين (والمتأخرة منها)
  const soonPays = report.payments.filter((i) => i.dueDate && i.dueDate <= addDays(report.day, 14)).slice(0, 3);
  const left = daysLeft(event.endDate);
  const health = totals.plannedWithContingency > 0 ? projectHealth(progress, report) : null;
  const snagPhotoStore = useMemo(() => photoStore(storage.mode, event.id, { max: 720, quality: 0.65 }), [storage.mode, event.id]);
  const alerts = useMemo(() => projectAlerts(phases, []), [phases, tasks, shown, all]);
  const editingTask = tasks.find((t) => t.id === editing) ?? null;

  const updatePhases = (next: ProjectPhase[]) => onChange({ ...bundle, event: { ...event, phases: next } });
  const patchPhase = (id: string, patch: Partial<ProjectPhase>) => updatePhases(phases.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const writing=useRef(new Set<string>());
  const [failed,recover]=useState<ProjectTask|null>(null);
  async function commitTask(task:ProjectTask){
    if(writing.current.has(task.id))return false;
    if(task.startDate&&task.dueDate&&task.dueDate<task.startDate){notify("نهاية المهمة تسبق بدايتها");return false}
    writing.current.add(task.id);
    const previous=tasks.find(t=>t.id===task.id);
    try{
      const saved=await storage.saveTask(task,previous?.updatedAt??null);
      onTaskSaved(saved,false);recover(f=>f?.id===task.id?null:f);
      if(saved.status==="review")notify("أُرسلت للاعتماد");
      return true;
    }catch(e){
      if(!previous)recover(task);
      notify(e instanceof Error?e.message:"تعذّر حفظ المهمة");return false;
    }finally{writing.current.delete(task.id)}
  }
  async function dropTask(task:ProjectTask){
    if(writing.current.has(task.id))return false;
    writing.current.add(task.id);
    try{await storage.deleteTask(event.id,task.id,task.updatedAt);onTaskSaved(task,true);return true}
    catch(e){notify(e instanceof Error?e.message:"تعذّر حذف المهمة");return false}
    finally{writing.current.delete(task.id)}
  }

  function addPhase(title: string) {
    const name = title.trim();
    if (!name || phases.some((p) => p.title === name)) return;
    const phase: ProjectPhase = { id: uuid(), title: name, status: "pending", sections: [] };
    updatePhases([...phases, phase]);
    setPicked(phase.id);
    setNewPhase("");
  }

  function toggleDone(task: ProjectTask) {
    if(task.status==="review"&&manage){setEditing(task.id);return}
    const next = task.status === "done" || (task.status === "review"&&!manage) ? setTaskStatus(task, "active", role, profile.displayName) : finishTask(task, role, profile.displayName);
    void commitTask(next);

  }

  // ---------- عرض المقاول والعامل: مهامهم فقط ----------
  if (!all) {
    return (
      <div className="space-y-4">
        <Card className="flex items-center gap-4 p-5">
          <Ring value={shown.length ? shown.filter((t) => t.status === "done").length / shown.length : 0} size={84} stroke={8} color="var(--color-teal-700)">
            <b className="num text-lg">{shown.filter((t) => t.status === "done").length}/{shown.length}</b>
          </Ring>
          <div>
            <p className="title-md">مهامي في المشروع</p>
            <p className="text-sm text-ink-500">دورك: {ROLE_LABELS[role]}. لما تنهي مهمة تروح للمشرف يعتمدها.</p>
          </div>
        </Card>
        {shown.length === 0 ? (
          <Card className="p-6 text-center text-sm text-ink-500">ما عندك مهام هنا للحين.</Card>
        ) : (
          <Card className="divide-y divide-sand-100 p-2">
            {shown.map((t) => (
              <TaskRow key={t.id} task={t} bundle={bundle} phaseTitle={phases.find((p) => p.id === t.phaseId)?.title} editable={canEditTask(role, t, mine)} onToggle={() => toggleDone(t)} onOpen={() => setEditing(t.id)} />
            ))}
          </Card>
        )}
        <TaskSheet task={editingTask} bundle={bundle} role={role} mine={mine} actor={profile.displayName} onClose={() => setEditing(null)} onSave={commitTask} onDelete={dropTask} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {failed&&<Button onClick={()=>void commitTask(failed)}>إعادة محاولة حفظ «{failed.title}»</Button>}
      {/* الدائرة الكبيرة: إنجاز المشروع، والمصروف مقابل الميزانية، والأيام المتبقية */}
      <Card className="hero-bg overflow-hidden p-5 text-white">
        <div className="flex items-center gap-5">
          <Ring value={progress} size={116} stroke={10} color="var(--color-saffron-400, #f4b860)">
            <span className="grid justify-items-center gap-0.5">
              <b className="num text-3xl font-bold leading-none">{pct(progress)}</b>
              <span className="text-xs text-teal-100">الإنجاز الفعلي</span>
            </span>
          </Ring>
          <div className="min-w-0 flex-1 space-y-2 text-sm">
            {/* الإنجاز الفعلي في الدائرة، واستهلاك الميزانية هنا بنسبته. الأرقام نفسها في الشريط أعلى الصفحة فلا نكررها */}
            <div>
              <p className="flex items-baseline justify-between gap-2 text-xs text-teal-100">
                <span>استهلاك الميزانية</span>
                <b className="num text-base text-white">{pct(used)}</b>
              </p>
              <span className="meter mt-1" data-over={used > 1 || undefined}><i style={{ width: `${Math.min(100, used * 100)}%` }} /></span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span>
                {left === null ? "بلا تاريخ نهاية" : left >= 0 ? <>باقي <b className="num">{left}</b> يوم</> : <>متأخر <b className="num">{-left}</b> يوم</>}
              </span>
              <span>
                المهام <b className="num">{tasks.filter((t) => t.status === "done").length}</b> من <b className="num">{tasks.length}</b>
              </span>
            </div>
          </div>
        </div>
        {health && (
          // صحة المشروع: الفرق بين الصرف والإنجاز، والباقي بعد الدفعة القادمة
          <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-white/10 p-3 text-sm" aria-label="صحة المشروع">
            <div className="min-w-0">
              <p className="text-xs text-teal-100">الصرف مقابل الإنجاز</p>
              <p className={health.tone === "spend-ahead" ? "font-bold text-[#ffc9a8]" : "font-bold"}>
                <span className="num" dir="ltr">{health.gap > 0 ? "+" : ""}{health.gap}</span> <span>نقطة</span>{" · "}
                <span>{health.tone === "balanced" ? "متوازن" : health.tone === "spend-ahead" ? "الصرف أسرع" : "الإنجاز أسرع"}</span>
              </p>
            </div>
            {health.next && health.afterNext != null && (
              <div className="min-w-0">
                <p className="text-xs text-teal-100">يبقى بعد الدفعة القادمة</p>
                <p className={health.afterNext < 0 ? "num font-bold text-[#ffc9a8]" : "num font-bold"}>{formatMoney(health.afterNext, event.baseCurrency)}</p>
              </div>
            )}
            {health.gap > 0 && <p className="col-span-2 text-xs text-teal-100">تقدّم الصرف على الإنجاز يكون طبيعي أحيانًا بسبب شراء المواد أو الدفعات المقدّمة.</p>}
          </div>
        )}
        {(alerts.length > 0 || soonPays.length > 0 || report.lateTasks.length + report.review.length > 0) && (
          <ul className="mt-4 space-y-1.5 rounded-2xl bg-white/10 p-3 text-sm">
            <li className="text-xs font-bold text-teal-100">يحتاج انتباهك</li>
            {/* المهام المتأخرة والاعتمادات المطلوبة قبل أي شي ثاني، وتنفتح بضغطة */}
            {[...report.lateTasks, ...report.review].slice(0, 4).map((t) => (
              <li key={t.id} className="flex items-start gap-2">
                <Icon name={t.status === "review" ? "hand" : "clock"} size={15} />
                <button type="button" className="min-w-0 text-start underline-offset-4 hover:underline" onClick={() => setEditing(t.id)}>
                  <span>{t.status === "review" ? "بانتظار اعتمادك" : "مهمة متأخرة"}</span> <b translate="no">{t.title}</b>
                </button>
              </li>
            ))}
            {soonPays.map((i) => (
              <li key={i.id} className="flex items-start gap-2">
                <Icon name={i.dueDate! < report.day ? "alert" : "calendar"} size={15} />
                <button type="button" disabled={!paymentAction} className="min-w-0 text-start underline-offset-4 enabled:hover:underline" onClick={() => paymentAction?.(i)}>
                  <span>{i.dueDate! < report.day ? "دفعة متأخرة" : "دفعة قادمة"}</span>{" "}
                  <b translate="no">{i.title}</b> <span className="num">{formatMoney(report.due(i), event.baseCurrency)}</span>{" "}
                  <span className="text-teal-100">{formatDate(i.dueDate)}</span>
                </button>
              </li>
            ))}
            {(expanded?alerts:alerts.slice(0, 4)).map((a, i) => (
              <li key={i} className="flex items-start gap-2">
                <Icon name={a.kind === "overdue" ? "clock" : a.kind === "review" ? "hand" : "pause"} size={15} />
                {a.taskId ? (
                  <button className="text-start underline-offset-4 hover:underline" onClick={() => setEditing(a.taskId!)}>
                    {a.text}
                  </button>
                ) : (
                  <span>{a.text}</span>
                )}
              </li>
            ))}
            {alerts.length > 4 && <li className="text-teal-100"><button onClick={()=>setExpanded(!expanded)}>{expanded?"عرض أقل":"عرض بقية التنبيهات ("+(alerts.length-4)+")"}</button></li>}
          </ul>
        )}
      </Card>

      <ProjectOverview tab={tab} setTab={setTab} updateItems={items=>onChange({...bundle,items})} key={event.id} add={(title,notes,phaseId)=>commitTask(newTask(event.id,{title,notes,phaseId:phases.some(p=>p.id===phaseId)?phaseId:null},nextSort(tasks)))} bundle={bundle} edit={lead?paymentAction:undefined} openTask={setEditing} openPhase={id=>{
        setPicked(id);
        requestAnimationFrame(()=>document.getElementById(`phase-${id}`)?.scrollIntoView({block:"start"}));
      }}/>
      {tab === 0 && phases.length > 0 && <Snags photos={snagPhotoStore} bundle={bundle} tasks={shown} role={role} actorName={profile.displayName} mine={mine} commit={commitTask} nextSort={nextSort(tasks)} />}
      {tab === 1 && <>
      {/* القوالب لما يكون المشروع فاضي */}
      {phases.length === 0 && (
        <Card className="space-y-4 p-5">
          <div className="flex items-center gap-4">
            <div className="w-24 shrink-0">
              <Mascot mood="hello" size={96} />
            </div>
            <div>
              <p className="title-md">ابدأ من قالب</p>
              <p className="text-sm text-ink-500">كل قالب يضيف مراحله وأقسامه، وتقدر تعدّل أو تحذف أي شي بعدين.</p>
            </div>
          </div>
          {lead ? (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                {PROJECT_TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      const next = applyTemplate(event, t);
                      onChange({ ...bundle, event: next });
                      setPicked(next.phases?.[0]?.id ?? null);
                      notify(next.phases?.some((p) => p.budget && !event.phases?.some((e) => e.id === p.id)) ? `أُضيفت مراحل «${t.name}» ووُزّعت الميزانية عليها حسب القالب` : `أُضيفت مراحل «${t.name}»`);
                    }}
                    className="press rounded-2xl border border-sand-200 bg-surface p-3 text-start hover:border-teal-600"
                  >
                    <b className="block font-display text-lg">{t.name}</b>
                    <span className="text-xs text-ink-500">
                      {t.hint}، {t.phases.length} مراحل
                    </span>
                  </button>
                ))}
              </div>
              <PhaseAdder value={newPhase} onChange={setNewPhase} onAdd={addPhase} label="أو أضف أول مرحلة بنفسك" />
            </>
          ) : (
            <p className="text-sm text-ink-500">ما فيه مراحل للحين.</p>
          )}
        </Card>
      )}

      {/* قائمة واحدة لكل المراحل، والمرحلة المختارة تنفتح تفاصيلها تحت سطرها */}
      {phases.length > 0 && (
        <Card className="p-4">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h2 className="title-md">كل المراحل</h2>
            <button className="press min-h-11 rounded-full px-3 text-xs font-semibold text-teal-700 hover:bg-sand-100" onClick={() => setOrder(order === "asc" ? "desc" : "asc")}>
              {order === "asc" ? "↓ من أول مرحلة" : "↑ من الأحدث"}
            </button>
          </div>
          {/* خط زمني عملي: المكتملة بالأخضر، الجارية بالنحاس، القادمة رمادية، ومصروف وإنجاز كل مرحلة في سطرها */}
          <ol className="phase-tl divide-y divide-sand-100">
            {sortedPhases(phases, order).map((p) => {
              const open = selected?.id === p.id;
              const sum = report.timeline.find((x) => x.id === p.id);
              const cap = p.budget || sum?.planned || 0;
              const over = sum ? Math.max(0, sum.spent - cap) : 0;
              return (
                <li key={p.id} id={`phase-${p.id}`} data-status={p.status} className="scroll-mt-24">
                  <button onClick={() => setPicked(open ? null : p.id)} aria-expanded={open} className="press flex w-full items-center gap-3 py-3 text-start">
                    <Ring value={phaseProgress(p, tasks)} size={48} stroke={5} color={RING[p.status]}>
                      <b className="num text-2xs">{pct(phaseProgress(p, tasks))}</b>
                    </Ring>
                    <span className="min-w-0 flex-1">
                      <b className="block break-words">{p.title}{p.status === "active" && <span className="phase-now">الحالية</span>}</b>
                      <span className="block text-xs text-ink-500">
                        {WORK_STATUS[p.status]}
                        {(p.startDate || p.endDate) && <> · {p.startDate ? formatDate(p.startDate) : "بداية غير محددة"} — {p.endDate ? formatDate(p.endDate) : "نهاية غير محددة"}</>}
                      </span>
                      {sum && (sum.spent > 0 || cap > 0) && (
                        <span className="block text-xs text-ink-700">
                          المصروف <span className="num">{formatMoney(sum.spent, event.baseCurrency)}</span> من <span className="num">{formatMoney(cap, event.baseCurrency)}</span>
                        </span>
                      )}
                      {sum?.late && <span className="block text-xs font-bold text-over-600">تجاوزت موعدها</span>}
                      {over > 0 && <span className="block text-xs font-bold text-over-600">تجاوز بمقدار {formatMoney(over, event.baseCurrency)}</span>}
                    </span>
                    <span className="summary-chev shrink-0 text-ink-500" aria-hidden />
                  </button>
                  {open && (
                    <div className="pb-4">
                    <PhasePanel
                      key={p.id}
                      phase={p}
                      bundle={bundle}
                      tasks={tasks}
                      manage={lead}
                      role={role}
                      mine={mine}
                      onPatch={(patch) => patchPhase(p.id, patch)}
                      onRemove={async () => {
                        if (!(await ask(`حذف مرحلة «${p.title}»؟ مهامها ومصاريفها تبقى بدون مرحلة.`))) return;
                        const next = removePhase(bundle, p.id);
                        onChange(next);
                        for (const t of next.tasks ?? []) if (t.phaseId === null && tasks.find((o) => o.id === t.id)?.phaseId === p.id) void storage.saveTask(t).then(saved=>onTaskSaved(saved,false)).catch(()=>notify("تعذّر تحديث ارتباط المهمة بالمرحلة. أعد فتح المشروع."));
                        setPicked(null);
                      }}
                      onMoveEarlier={() => {
                        const i = phases.findIndex((p) => p.id === p.id);
                        if (i <= 0) return;
                        const next = [...phases];
                        [next[i - 1], next[i]] = [next[i], next[i - 1]];
                        updatePhases(next);
                      }}
                      onAddTask={(title, sectionId) => void commitTask(newTask(event.id, { title, phaseId: p.id, sectionId }, nextSort(tasks)))}
                      onToggle={toggleDone}
                      onOpenTask={(t) => setEditing(t.id)}
                    />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      {phases.length > 0 && lead && (
        <Card className="p-4">
          <PhaseAdder value={newPhase} onChange={setNewPhase} onAdd={addPhase} label="مرحلة جديدة" />
        </Card>
      )}

      {/* مهام بلا مرحلة */}
      {tasks.some((t) => !t.phaseId || !phases.some((p) => p.id === t.phaseId)) && (
        <Card className="p-4">
          <h3 className="mb-2 font-bold">مهام بلا مرحلة</h3>
          <div className="divide-y divide-sand-100">
            {tasks
              .filter((t) => !t.phaseId || !phases.some((p) => p.id === t.phaseId))
              .map((t) => (
                <TaskRow key={t.id} task={t} bundle={bundle} editable={canEditTask(role, t, mine)} onToggle={() => toggleDone(t)} onOpen={() => setEditing(t.id)} />
              ))}
          </div>
        </Card>
      )}

      </>}

      {tab === 0 && <TeamCard bundle={bundle} lead={lead} onSetRole={(p, r) => onChange({ ...bundle, participants: bundle.participants.map((x) => (x.id === p.id ? { ...x, projectRole: r } : x)) })} />}

      <TaskSheet task={editingTask} bundle={bundle} role={role} mine={mine} actor={profile.displayName} onClose={() => setEditing(null)} onSave={commitTask} onDelete={dropTask} />
    </div>
  );
}

function PhaseAdder({ value, onChange, onAdd, label }: { value: string; onChange: (v: string) => void; onAdd: (v: string) => void; label: string }) {
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onAdd(value);
      }}
    >
      <TextInput className="min-w-0 flex-1" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} />
      <Button type="submit" disabled={!value.trim()}>
        إضافة
      </Button>
    </form>
  );
}

function PhasePanel({
  phase,
  bundle,
  tasks,
  manage,
  role,
  mine,
  onPatch,
  onRemove,
  onMoveEarlier,
  onAddTask,
  onToggle,
  onOpenTask,
}: {
  phase: ProjectPhase;
  bundle: EventBundle;
  tasks: ProjectTask[];
  manage: boolean;
  role: ProjectRole;
  mine: string[];
  onPatch: (patch: Partial<ProjectPhase>) => void;
  onRemove: () => void;
  onMoveEarlier: () => void;
  onAddTask: (title: string, sectionId: string | null) => void;
  onToggle: (t: ProjectTask) => void;
  onOpenTask: (t: ProjectTask) => void;
}) {
  const [sectionName, setSectionName] = useState("");
  const sections = phase.sections ?? [];
  const own = tasks.filter((t) => t.phaseId === phase.id);
  const expenses = bundle.items.filter((i) => i.phaseId === phase.id);
  const planned = expenses.reduce((s, i) => s + itemPlannedBase(i,bundle.event.baseCurrency), 0);
  const actual = expenses.reduce((s, i) => s + (itemActualBase(i,bundle.event.baseCurrency) ?? 0), 0);
  const groups: { section: ProjectSection | null; list: ProjectTask[] }[] = [
    ...sections.map((s) => ({ section: s, list: own.filter((t) => t.sectionId === s.id) })),
    { section: null, list: own.filter((t) => !t.sectionId || !sections.some((s) => s.id === t.sectionId)) },
  ];

  const patchSections = (next: ProjectSection[]) => onPatch({ sections: next });

  return (
    <div className="space-y-4 rounded-2xl border border-sand-200 p-3 sm:p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {manage ? (
            <TextInput
              key={phase.title}
              aria-label="اسم المرحلة"
              className="font-display text-lg font-bold"
              defaultValue={phase.title}
              onBlur={(e) => {
                const t = e.currentTarget.value.trim();
                if (!t) e.currentTarget.value = phase.title;
                else if (t !== phase.title) onPatch({ title: t });
              }}
            />
          ) : (
            null
          )}
          <p className="mt-1 text-xs text-ink-500">
            مصاريفها: المخطط <span className="num">{formatMoney(planned, bundle.event.baseCurrency)}</span>، المدفوع <span className="num">{formatMoney(actual, bundle.event.baseCurrency)}</span>
          </p>
        </div>
      </div>

      <Field label="ميزانية المرحلة (اختياري)" hint={phase.budget ? (planned > phase.budget ? `المخطط في البنود أعلى من الميزانية بـ ${formatMoney(planned - phase.budget, bundle.event.baseCurrency)}` : `باقي للتخطيط ${formatMoney(phase.budget - planned, bundle.event.baseCurrency)}${actual > phase.budget ? ` · المدفوع تجاوزها بـ ${formatMoney(actual - phase.budget, bundle.event.baseCurrency)}` : ""}`) : "حدّد سقفًا لتظهر المقارنة بالمخطط والمدفوع"}>
        <AmountInput key={phase.id + "-b-" + (phase.budget ?? "")} value={phase.budget ?? null} nullable disabled={!manage} ariaLabel="ميزانية المرحلة" onCommit={(v) => { if (v !== (phase.budget ?? null) && (v === null || v >= 0)) onPatch({ budget: v }); }} />
      </Field>
      <Field label="وزن المرحلة في الإنجاز" hint="الوزن 2 يعادل ضعف مرحلة وزنها 1. كل المراحل تبدأ بوزن متساوٍ.">
        <TextInput key={phase.id+"-"+phase.progressWeight} type="number" min={1} max={100} disabled={!manage} defaultValue={phase.progressWeight||1} onBlur={e=>{const n=Number(e.target.value);if(n>=1&&n<=100&&Number.isInteger(n))onPatch({progressWeight:n});else e.target.value=String(phase.progressWeight||1)}}/>
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="الحالة">
          <Select disabled={!manage} value={phase.status} onChange={e=>{if(e.target.value==="done"&&own.some(t=>t.status!=="done"))return void tell("أنهِ المهام واعتمدها قبل إغلاق المرحلة");onPatch({status:e.target.value as ProjectPhase["status"],pauseReason:e.target.value==="paused"?phase.pauseReason??"":null})}}>
            {PHASE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {WORK_STATUS[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="البداية">
          <TextInput type="date" disabled={!manage} value={phase.startDate ?? ""} onChange={(e) => onPatch({ startDate: e.target.value || null })} />
        </Field>
        <Field label="النهاية">
          <TextInput type="date" disabled={!manage} value={phase.endDate ?? ""} onChange={(e) => onPatch({ endDate: e.target.value || null })} />
        </Field>
      </div>
      {phase.status === "paused" && (
        <Field label="ليش متوقفة؟" hint="حتى يعرف الفريق وش ينتظر">
          <TextInput
            key={`r-${phase.id}`}
            disabled={!manage}
            defaultValue={phase.pauseReason ?? ""}
            placeholder="بانتظار مواد، اعتماد، أو دفعة"
            onBlur={(e) => e.currentTarget.value !== (phase.pauseReason ?? "") && onPatch({ pauseReason: e.currentTarget.value.trim() || null })}
          />
        </Field>
      )}

      {groups.map(({ section, list }) =>
        section || list.length || canManage(role) ? (
          <section key={section?.id ?? "none"} className="rounded-2xl bg-sand-50 p-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              {section && manage ? (
                <TextInput
                  key={section.title}
                  aria-label="اسم القسم"
                  className="h-9 max-w-[60%] bg-transparent font-bold"
                  defaultValue={section.title}
                  onBlur={(e) => {
                    const t = e.currentTarget.value.trim();
                    if (!t) e.currentTarget.value = section.title;
                    else if (t !== section.title) patchSections(sections.map((s) => (s.id === section.id ? { ...s, title: t } : s)));
                  }}
                />
              ) : (
                <h4 className="font-bold">{section ? section.title : sections.length ? "عام" : "المهام"}</h4>
              )}
              <div className="flex items-center gap-1">
                <span className="text-xs text-ink-500">
                  <span className="num">{list.filter((t) => t.status === "done").length}/{list.length}</span>
                </span>
                {section && manage && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`حذف قسم ${section.title}`}
                    onClick={async () => {
                      if (list.length && !(await ask(`حذف قسم «${section.title}»؟ مهامه تنتقل إلى «عام».`))) return;
                      patchSections(sections.filter((s) => s.id !== section.id));
                    }}
                  >
                    ✕
                  </Button>
                )}
              </div>
            </div>
            <div className="divide-y divide-sand-100">
              {list.map((t) => (
                <TaskRow key={t.id} task={t} bundle={bundle} editable={canEditTask(role, t, mine)} onToggle={() => onToggle(t)} onOpen={() => onOpenTask(t)} />
              ))}
            </div>
            {canManage(role) && <QuickTask onAdd={(title) => onAddTask(title, section?.id ?? null)} />}
          </section>
        ) : null,
      )}

      {manage && (
        <div className="flex flex-wrap items-center gap-2 border-t border-sand-100 pt-3">
          <form
            className="flex min-w-[220px] flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const t = sectionName.trim();
              if (!t) return;
              patchSections([...sections, { id: uuid(), title: t }]);
              setSectionName("");
            }}
          >
            <TextInput className="min-w-0 flex-1" aria-label="قسم جديد" placeholder="قسم جديد (كهرباء، سباكة…)" value={sectionName} onChange={(e) => setSectionName(e.target.value)} />
            <Button type="submit" variant="secondary" disabled={!sectionName.trim()}>
              إضافة قسم
            </Button>
          </form>
          <Button size="sm" variant="ghost" onClick={onMoveEarlier}>
            ↑ قدّمها
          </Button>
          <Button size="sm" variant="ghost" onClick={onRemove}>
            حذف المرحلة
          </Button>
        </div>
      )}
    </div>
  );
}

function QuickTask({ onAdd }: { onAdd: (title: string) => void }) {
  const [title, setTitle] = useState("");
  return (
    <form
      className="mt-2 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const t = title.trim();
        if (!t) return;
        onAdd(t);
        setTitle("");
      }}
    >
      <TextInput className="h-10 min-w-0 flex-1 bg-surface" aria-label="مهمة جديدة" placeholder="+ مهمة جديدة" value={title} onChange={(e) => setTitle(e.target.value)} />
      {title.trim() && (
        <Button type="submit" size="sm">
          إضافة
        </Button>
      )}
    </form>
  );
}

function TaskRow({ task, bundle, phaseTitle, editable, onToggle, onOpen }: { task: ProjectTask; bundle: EventBundle; phaseTitle?: string; editable: boolean; onToggle: () => void; onOpen: () => void }) {
  const who = bundle.participants.find((p) => p.id === task.assigneeId);
  const late = isOverdue(task);
  const steps = taskSteps(task).length;
  const stepsDone = taskSteps(task).filter((s) => s.done).length;
  const done = task.status === "done";
  return (
    <div className={cx("flex items-center gap-3 py-2.5", done && "is-done")}>
      <button
        type="button"
        disabled={!editable}
        onClick={onToggle}
        aria-label={done ? `إرجاع ${task.title}` : `إنهاء ${task.title}`}
        className={cx(
          "press grid size-7 shrink-0 place-items-center rounded-full border-2 text-sm",
          done ? "border-save-600 bg-save-600 text-white" : task.status === "review" ? "border-saffron-500 text-saffron-800" : "border-sand-300 text-transparent",
          !editable && "opacity-50",
        )}
      >
        {done ? "✓" : task.status === "review" ? "…" : "✓"}
      </button>
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-start">
        <span className={cx("block truncate font-semibold", done && "text-ink-500 line-through decoration-1")}>{task.title}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-500">
          {phaseTitle && <span>{phaseTitle}</span>}
          {who && <span><Icon name="user" size={13} /> {who.displayName}</span>}
          {task.dueDate && <span className={cx(late && "font-bold text-over-600")}>{late ? "تأخرت، " : ""}{formatDate(task.dueDate)}</span>}
          {steps > 0 && <span><Icon name="checkSquare" size={13} /> <span className="num">{stepsDone}/{steps}</span></span>}
        </span>
      </button>
      {(task.status === "review" || task.status === "paused" || task.status === "active") && <Badge tone={TONE[task.status]}>{WORK_STATUS[task.status]}</Badge>}
    </div>
  );
}

function TaskSheet({
  task,
  bundle,
  role,
  mine,
  actor,
  onClose,
  onSave,
  onDelete,
}: {
  task: ProjectTask | null;
  bundle: EventBundle;
  role: ProjectRole;
  mine: string[];
  actor: string;
  onClose: () => void;
  onSave: (t: ProjectTask) => void | Promise<boolean>;
  onDelete: (t: ProjectTask) => void | Promise<boolean>;
}) {
  return (
    <Sheet open={!!task} onClose={onClose} title={task?.title ?? ""}>
      {task && <TaskForm key={task.id} task={task} bundle={bundle} role={role} mine={mine} actor={actor} onClose={onClose} onSave={onSave} onDelete={onDelete} />}
    </Sheet>
  );
}

function TaskForm({
  task,
  bundle,
  role,
  mine,
  actor,
  onClose,
  onSave,
  onDelete,
}: {
  task: ProjectTask;
  bundle: EventBundle;
  role: ProjectRole;
  mine: string[];
  actor: string;
  onClose: () => void;
  onSave: (t: ProjectTask) => void | Promise<boolean>;
  onDelete: (t: ProjectTask) => void | Promise<boolean>;
}) {
  const [draft, setDraft] = useState<ProjectTask>(task);
  const [step, setStep] = useState("");
  const manage = canManage(role);
  const editable = canEditTask(role, task, mine);
  const phases = bundle.event.phases ?? [];
  const sections = phases.find((p) => p.id === draft.phaseId)?.sections ?? [];
  const set = (patch: Partial<ProjectTask>) => setDraft((d) => ({ ...d, ...patch }));
  const statuses = TASK_STATUSES.filter((s) => manage || s !== "done" || task.status==="done");

  const save = (t: ProjectTask) => {
    void Promise.resolve(onSave({ ...t, updatedAt: new Date().toISOString() })).then(ok=>{if(ok)onClose()});
  };

  return (
    <div className="space-y-4">
      {task.status === "review" && manage && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-saffron-100 p-3">
          <p className="text-sm text-saffron-800">أنهاها المنفّذ وتنتظر اعتمادك.</p>
          <Button size="sm" onClick={() => save(finishTask(draft, role, actor))}>
            اعتماد
          </Button>
        </div>
      )}
      {task.status === "done" && task.approvedBy && <p className="text-xs text-save-600">اعتمدها {task.approvedBy}</p>}
      <Field label="المهمة">
        <TextInput disabled={!manage} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="الحالة" hint={!manage ? "لما تنهيها تروح للمشرف يعتمدها" : undefined}>
          <Select
            disabled={!editable}
            value={draft.status}
            onChange={(e) => setDraft((d) => setTaskStatus(d, e.target.value as WorkStatus, role, actor))}
          >
            {statuses.map((s) => (
              <option key={s} value={s}>
                {WORK_STATUS[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="المسؤول">
          <Select disabled={!manage} value={draft.assigneeId ?? ""} onChange={(e) => set({ assigneeId: e.target.value || null })}>
            <option value="">بدون</option>
            {bundle.participants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName} ({ROLE_LABELS[roleOf(bundle, p)]})
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {draft.status === "paused" && (
        <Field label="ليش متوقفة؟">
          <TextInput disabled={!editable} value={draft.pauseReason ?? ""} placeholder="بانتظار مواد، اعتماد، أو دفعة" onChange={(e) => set({ pauseReason: e.target.value || null })} />
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="تبدأ">
          <TextInput type="date" disabled={!manage} value={draft.startDate ?? ""} onChange={(e) => set({ startDate: e.target.value || null })} />
        </Field>
        <Field label="آخر موعد">
          <TextInput type="date" disabled={!manage} value={draft.dueDate ?? ""} onChange={(e) => set({ dueDate: e.target.value || null })} />
        </Field>
      </div>
      {manage && phases.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="المرحلة">
            <Select value={draft.phaseId ?? ""} onChange={(e) => set({ phaseId: e.target.value || null, sectionId: null })}>
              <option value="">بدون مرحلة</option>
              {phases.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </Select>
          </Field>
          {sections.length > 0 && (
            <Field label="القسم">
              <Select value={draft.sectionId ?? ""} onChange={(e) => set({ sectionId: e.target.value || null })}>
                <option value="">عام</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      )}

      <div>
        <p className="mb-1 text-sm font-semibold text-ink-700">قائمة التحقق</p>
        <ul className="space-y-1">
          {draft.checklist.filter((s) => !isPhotoStep(s)).map((s) => (
            <li key={s.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-5 accent-[var(--color-teal-700)]"
                disabled={!editable}
                checked={s.done}
                onChange={(e) => set({ checklist: draft.checklist.map((x) => (x.id === s.id ? { ...x, done: e.target.checked } : x)) })}
                aria-label={s.title}
              />
              <span className={cx("flex-1 text-sm", s.done && "text-ink-500 line-through")}>{s.title}</span>
              {manage && (
                <button className="text-xs text-ink-500" aria-label={`حذف ${s.title}`} onClick={() => set({ checklist: draft.checklist.filter((x) => x.id !== s.id) })}>
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
        {editable && (
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const t = step.trim();
              if (!t) return;
              set({ checklist: [...draft.checklist, newStep(t)] });
              setStep("");
            }}
          >
            <TextInput className="h-10 min-w-0 flex-1" aria-label="خطوة جديدة" placeholder="+ خطوة" value={step} onChange={(e) => setStep(e.target.value)} />
            {step.trim() && (
              <Button size="sm" type="submit" variant="secondary">
                إضافة
              </Button>
            )}
          </form>
        )}
      </div>

      <Field label="ملاحظات وتعليمات">
        <textarea
          disabled={!editable}
          className="min-h-20 w-full rounded-xl border border-sand-200 bg-surface px-3 py-2 text-sm"
          value={draft.notes ?? ""}
          onChange={(e) => set({ notes: e.target.value || null })}
        />
      </Field>

      <div className="flex gap-2">
        {editable && (
          <Button size="lg" className="flex-1" disabled={!draft.title.trim()} onClick={() => save({ ...draft, title: draft.title.trim() })}>
            حفظ
          </Button>
        )}
        {manage && (
          <Button
            size="lg"
            variant="ghost"
            onClick={async () => {
              if (!(await ask(`حذف «${task.title}»؟`))) return;
              void Promise.resolve(onDelete(task)).then(ok=>{if(ok)onClose()});
            }}
          >
            حذف
          </Button>
        )}
      </div>
    </div>
  );
}

function TeamCard({ bundle, lead, onSetRole }: { bundle: EventBundle; lead: boolean; onSetRole: (p: Participant, role: ProjectRole | null) => void }) {
  const [open, setOpen] = useState(false);
  const tasks = bundle.tasks ?? [];
  return (
    <Card className="p-4">
      <button className="flex w-full items-center justify-between gap-2" onClick={() => setOpen(!open)} aria-expanded={open}>
        <h2 className="title-md">الفريق والأدوار</h2>
        <span className="text-sm text-ink-500">
          <span className="num">{bundle.participants.filter((p) => !p.removedAt).length}</span> {open ? "▴" : "▾"}
        </span>
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-ink-500">أضف الأشخاص من تبويب «المشاركون» برقم الجوال، ثم حدّد دور كل واحد هنا.</p>
          {bundle.participants.filter((p) => !p.removedAt).map((p) => {
            const r = roleOf(bundle, p);
            const assigned = tasks.filter(t=>t.assigneeId===p.id);
            const open=assigned.filter(t=>t.status!=="done").length;
            const overdue=assigned.filter(t=>isOverdue(t)).length;
            const awaiting=assigned.filter(t=>t.status==="review").length;
            return (
              <div key={p.id} className="min-w-0 space-y-2 rounded-2xl bg-sand-50 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <bdi className="min-w-0 font-semibold [overflow-wrap:anywhere]">{p.displayName}</bdi>
                  {(r === "owner" || !lead) && <span className="shrink-0"><Badge tone="teal">{ROLE_LABELS[r]}</Badge></span>}
                </div>
                {lead && r !== "owner" && (
                  <Select className="block w-full min-w-0 max-w-full" aria-label={`دور ${p.displayName}`} value={p.projectRole ?? "viewer"} onChange={(e) => onSetRole(p, e.target.value as ProjectRole)}>
                    {ASSIGNABLE_ROLES.map((x) => (
                      <option key={x} value={x}>
                        {ROLE_LABELS[x]}
                      </option>
                    ))}
                  </Select>
                )}
                <p className="text-sm leading-6 text-ink-700">{ROLE_HINTS[r]}</p>
                <div className="flex flex-wrap gap-2 text-xs leading-5 text-ink-500">
                  <span>{p.weight>0?"حصة مالية "+p.weight:"خارج تقسيم المصاريف"}</span>
                  {open>0&&<span>مهام مفتوحة · {open}</span>}
                  {overdue>0&&<span className="font-bold text-red-800">منها متأخرة · {overdue}</span>}
                  {awaiting>0&&<span>بانتظار الاعتماد · {awaiting}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}


