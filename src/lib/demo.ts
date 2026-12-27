// وضع التجربة قبل التسجيل: بيانات نموذجية محلية فقط (رحلة + مشروع)، لا تُرسل لأي خادم.
// تُحفظ تحت مفتاح منفصل وتُمسح عند الخروج من التجربة، فلا تختلط ببيانات حساب حقيقي.

import type { EventBundle, Profile } from "../types/budget.ts";
import { getLang } from "./i18n.ts";
import { createEventBundle, createItem, createParticipant } from "./factory.ts";
import { nowIso, uuid } from "./ids.ts";
import { newTask } from "./project.ts";

export const DEMO_KEY = "qatta:demo:db";

export interface DemoDb {
  version: 1;
  currentProfileId: string;
  profiles: Profile[];
  bundles: Record<string, EventBundle>;
}

/** أسماء العينة بلغة الواجهة وقت تجهيزها */
const L = (ar: string, en: string) => (getLang() === "en" ? en : ar);

const isoDay = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

export function buildDemoDb(): DemoDb {
  const me: Profile = { id: uuid(), phoneNormalized: "", displayName: L("أنت", "You"), createdAt: nowIso() };

  // رحلة مع صديقين: من دفع ماذا، واستبعاد سارة من الحلوى، وقطة جاهزة للتسوية
  const trip = createEventBundle(me, {
    name: L("رحلة أبها (تجربة)", "Abha trip (sample)"),
    type: "trip",
    baseCurrency: "SAR",
    startDate: isoDay(14),
    endDate: isoDay(17),
    budgetMode: "top_down",
    totalBudget: 6000,
    contingencyPercent: 10,
  });
  const mine = trip.participants[0];
  const khalid = createParticipant(trip.event.id, { displayName: L("خالد", "Khalid") });
  const sara = createParticipant(trip.event.id, { displayName: L("سارة", "Sara") });
  trip.participants.push(khalid, sara);
  const cat = (k: string) => trip.categories.find((c) => c.key === k)?.key ?? trip.categories[0].key;
  trip.items = [
    createItem(trip.event, { title: L("تذاكر الطيران", "Flights"), categoryKey: cat("transport"), plannedAmount: 2100, actualAmount: 1980, status: "paid", paidByParticipantId: mine.id }),
    createItem(trip.event, { title: L("الشاليه ثلاث ليالٍ", "Chalet, 3 nights"), categoryKey: cat("lodging"), plannedAmount: 2400, actualAmount: 2550, status: "paid", paidByParticipantId: khalid.id }),
    createItem(trip.event, { title: L("عشاء أول ليلة", "First-night dinner"), categoryKey: cat("food"), plannedAmount: 300, actualAmount: 240, status: "paid", paidByParticipantId: sara.id }),
    createItem(trip.event, { title: L("حلى", "Dessert"), categoryKey: cat("food"), plannedAmount: 60, actualAmount: 60, status: "paid", paidByParticipantId: mine.id, excludedParticipantIds: [sara.id] }),
    createItem(trip.event, { title: L("تلفريك السودة", "Al Soudah cable car"), categoryKey: cat("activities"), plannedAmount: 450, actualAmount: null, status: "planned", dueDate: isoDay(15) }),
  ];

  // مشروع صغير بمراحل ودفعات
  const project = createEventBundle(me, { name: L("ملحق البيت (تجربة)", "Home extension (sample)"), type: "project", baseCurrency: "SAR", startDate: isoDay(-40), endDate: isoDay(50), budgetMode: "top_down", totalBudget: 85000 });
  const phase = (title: string, status: "pending" | "active" | "done") => ({ id: uuid(), title, status });
  const phases = [phase(L("الأساسات", "Foundations"), "done"), phase(L("العظم", "Structure"), "active"), phase(L("التشطيب", "Finishing"), "pending")];
  project.event.phases = phases;
  const pk = project.categories[0].key;
  const owner = project.participants[0];
  const builder = createParticipant(project.event.id, { displayName: L("أبو فهد (المقاول)", "Abu Fahd (contractor)") });
  builder.projectRole = "contractor";
  project.participants.push(builder);
  const task = (title: string, at: number, status: "pending" | "active" | "review" | "done", due: number, by?: string) =>
    newTask(project.event.id, { title, phaseId: phases[at].id, status, dueDate: isoDay(due), assigneeId: by ?? null, doneAt: status === "done" ? nowIso() : null });
  project.tasks = [
    task(L("الحفر وصب القواعد", "Dig and pour footings"), 0, "done", -30, builder.id),
    task(L("العزل المائي", "Waterproofing"), 0, "done", -22, builder.id),
    task(L("الأعمدة والجسور", "Columns and beams"), 1, "done", -8, builder.id),
    task(L("صب السقف", "Pour the roof slab"), 1, "review", 2, builder.id),
    task(L("تمديدات الكهرباء", "Electrical wiring"), 1, "active", 9),
    task(L("البلاط", "Tiling"), 2, "pending", 25),
    task(L("الدهان", "Painting"), 2, "pending", 38),
  ];
  project.items = [
    createItem(project.event, { title: L("دفعة المقاول الأولى", "Contractor payment 1"), categoryKey: pk, phaseId: phases[0].id, plannedAmount: 20000, actualAmount: 20000, status: "paid", paidByParticipantId: owner.id, vendor: L("مؤسسة البناء (مثال)", "Build Co. (example)") }),
    createItem(project.event, { title: L("حديد وخرسانة", "Steel and concrete"), categoryKey: pk, phaseId: phases[1].id, plannedAmount: 18000, actualAmount: 19350, status: "paid", paidByParticipantId: owner.id, vendor: L("مصنع الخرسانة (مثال)", "Concrete plant (example)") }),
    createItem(project.event, { title: L("دفعة المقاول الثانية", "Contractor payment 2"), categoryKey: pk, phaseId: phases[1].id, plannedAmount: 20000, actualAmount: null, status: "booked", dueDate: isoDay(5), vendor: L("مؤسسة البناء (مثال)", "Build Co. (example)") }),
    createItem(project.event, { title: L("بلاط ودهان", "Tiles and paint"), categoryKey: pk, phaseId: phases[2].id, plannedAmount: 15000, actualAmount: null, status: "planned" }),
  ];

  return {
    version: 1,
    currentProfileId: me.id,
    profiles: [me],
    bundles: { [trip.event.id]: trip, [project.event.id]: project },
  };
}

/** يجهّز بيانات التجربة إذا لم تكن موجودة */
export function seedDemo(store: Pick<Storage, "getItem" | "setItem">): void {
  if (!store.getItem(DEMO_KEY)) store.setItem(DEMO_KEY, JSON.stringify(buildDemoDb()));
}

export function clearDemo(store: Pick<Storage, "removeItem">): void {
  store.removeItem(DEMO_KEY);
}
