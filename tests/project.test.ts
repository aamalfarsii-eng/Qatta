import { test } from "node:test";
import assert from "node:assert/strict";
import type { EventBundle, Participant, Profile } from "../src/types/budget.ts";
import {
  PROJECT_TEMPLATES,
  applyTemplate,
  daysLeft,
  finishTask,
  isOverdue,
  myRole,
  myTasksFromBundles,
  newTask,
  phaseProgress,
  projectAlerts,
  projectProgress,
  removePhase,
  setTaskStatus,
  visibleTasks,
} from "../src/lib/project.ts";

const owner: Profile = { id: "u-owner", phoneNormalized: "+966500000001", displayName: "أحمد", createdAt: "" };
const worker: Profile = { id: "u-worker", phoneNormalized: "+966500000002", displayName: "سالم", createdAt: "" };

function part(id: string, profileId: string | null, phone: string | null, role?: Participant["projectRole"]): Participant {
  return { id, eventId: "e1", profileId, displayName: id, phoneNormalized: phone, weight: 1, createdAt: "", projectRole: role };
}

function bundle(): EventBundle {
  const b: EventBundle = {
    event: {
      id: "e1", ownerId: owner.id, name: "بيت", type: "project", baseCurrency: "SAR", startDate: null, endDate: "2026-12-31",
      budgetMode: "bottom_up", totalBudget: 0, contingencyPercent: 0, shareToken: "t", sharePermission: "read", createdAt: "", updatedAt: "",
      phases: [
        { id: "p1", title: "الهيكل", status: "active" },
        { id: "p2", title: "التشطيب", status: "pending" },
      ],
    },
    participants: [part("a", owner.id, owner.phoneNormalized), part("w", null, worker.phoneNormalized, "worker")],
    categories: [],
    items: [{ id: "i1", eventId: "e1", phaseId: "p1", title: "حديد", vendor: null, categoryKey: "supplies", status: "planned", currency: "SAR", exchangeRate: 1, plannedAmount: 100, actualAmount: null, paidByParticipantId: null, dueDate: null, excludedParticipantIds: [], notes: null, createdAt: "", updatedAt: "" }],
    settlements: [],
  };
  b.tasks = [
    newTask("e1", { title: "صب القواعد", phaseId: "p1", status: "done" }),
    newTask("e1", { title: "البلوك", phaseId: "p1", assigneeId: "w", dueDate: "2026-12-01" }),
    newTask("e1", { title: "البلاط", phaseId: "p2" }),
  ];
  return b;
}

test("الأدوار: المالك، والمشارك بلا دور مشاهد، والعامل يرى مهامه فقط", () => {
  const b = bundle();
  assert.equal(myRole(b, owner), "owner");
  assert.equal(myRole(b, worker), "worker");
  b.participants[1].projectRole = null;
  assert.equal(myRole(b, worker), "viewer");
  b.participants[1].projectRole = "worker";
  assert.deepEqual(visibleTasks(b, worker).map((t) => t.title), ["البلوك"]);
  assert.equal(visibleTasks(b, owner).length, 3);
});

test("الإنهاء: العامل يرسلها للاعتماد، والمشرف ينهيها", () => {
  const t = bundle().tasks![1];
  const sent = finishTask(t, "worker", "سالم");
  assert.equal(sent.status, "review");
  assert.equal(sent.doneAt, null);
  const done = finishTask(sent, "supervisor", "خالد", "2026-12-12T00:00:00Z");
  assert.equal(done.status, "done");
  assert.equal(done.approvedBy, "خالد");
  const back = setTaskStatus(done, "active", "owner", "أحمد");
  assert.equal(back.doneAt, null);
  assert.equal(back.approvedBy, null);
});

test("التقدم من المهام، ومن حالة المرحلة إن لم توجد مهام", () => {
  const b = bundle();
  const [p1, p2] = b.event.phases!;
  assert.equal(phaseProgress(p1, b.tasks!), 0.5);
  assert.equal(phaseProgress(p2, b.tasks!), 0);
  assert.equal(projectProgress(b.event.phases!, b.tasks!), 0.25);
  assert.equal(projectProgress([{ ...p1, status: "done" }, p2], []), 0.5);
  assert.equal(phaseProgress({ ...p2, status: "done" }, []), 1);
});

test("التأخير والتنبيهات والأيام المتبقية", () => {
  const b = bundle();
  assert.equal(isOverdue(b.tasks![1], "2026-12-12"), true);
  assert.equal(isOverdue(b.tasks![0], "2026-12-12"), false);
  b.event.phases![1] = { ...b.event.phases![1], status: "paused", pauseReason: "بانتظار المواد" };
  const alerts = projectAlerts(b.event.phases!, b.tasks!, "2026-12-12");
  assert.deepEqual(alerts.map((a) => a.kind), ["overdue", "paused"]);
  assert.equal(daysLeft("2026-12-31", "2026-12-12"), 19);
  assert.equal(daysLeft(null), null);
});

test("القالب يضيف المراحل والأقسام بدون تكرار، وحذف المرحلة يفك مهامها ومصاريفها", () => {
  const b = bundle();
  const build = PROJECT_TEMPLATES.find((t) => t.id === "build")!;
  const ev = applyTemplate(b.event, build);
  assert.equal(ev.phases!.length, 2 + build.phases.length - 1); // «التشطيب» موجودة
  assert.ok(ev.phases!.find((p) => p.title === "التمديدات")!.sections!.some((s) => s.title === "الكهرباء"));
  assert.equal(applyTemplate(ev, build).phases!.length, ev.phases!.length);
  const removed = removePhase(b, "p1");
  assert.equal(removed.event.phases!.length, 1);
  assert.equal(removed.items[0].phaseId, null);
  assert.equal(removed.tasks!.filter((t) => t.phaseId === null).length, 2);
});

test("مهامي: من كل المشاريع، المتأخرة أولاً", () => {
  const b = bundle();
  b.tasks![2].assigneeId = "w";
  const mine = myTasksFromBundles([b], worker);
  assert.deepEqual(mine.map((m) => m.task.title), ["البلوك", "البلاط"]);
  assert.equal(mine[0].eventName, "بيت");
});


test("القالب يقترح ميزانية لكل مرحلة من الميزانية الكلية ومجموعها يطابق", () => {
  const b = bundle();
  const build = PROJECT_TEMPLATES.find((t) => t.id === "build")!;
  const ev = applyTemplate({ ...b.event, budgetMode: "top_down", phases: [], totalBudget: 100_001 }, build);
  const sum = ev.phases!.reduce((s, p) => s + (p.budget ?? 0), 0);
  assert.equal(sum, 100_001);
  assert.equal(ev.phases!.find((p) => p.title === "الهيكل الإنشائي")!.budget, 35_001);
  // بدون ميزانية كلية لا تُقترح ميزانيات
  const none = applyTemplate({ ...b.event, phases: [], totalBudget: 0 }, build);
  assert.ok(none.phases!.every((p) => p.budget == null));
  // ما خُصص لمراحل موجودة لا يتكرر
  const part = applyTemplate({ ...b.event, budgetMode: "top_down", phases: [{ id: "x", title: "قديمة", status: "pending", budget: 60_000 }], totalBudget: 100_000 }, build);
  assert.equal(part.phases!.reduce((s, p) => s + (p.budget ?? 0), 0), 100_000);
});
