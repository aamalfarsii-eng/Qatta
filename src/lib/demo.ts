// وضع التجربة قبل التسجيل: بيانات نموذجية محلية فقط (رحلة + مشروع)، لا تُرسل لأي خادم.
// تُحفظ تحت مفتاح منفصل وتُمسح عند الخروج من التجربة، فلا تختلط ببيانات حساب حقيقي.

import type { EventBundle, Profile } from "../types/budget.ts";
import { createEventBundle, createItem, createParticipant } from "./factory.ts";
import { nowIso, uuid } from "./ids.ts";

export const DEMO_KEY = "qatta:demo:db";

export interface DemoDb {
  version: 1;
  currentProfileId: string;
  profiles: Profile[];
  bundles: Record<string, EventBundle>;
}

const isoDay = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

export function buildDemoDb(): DemoDb {
  const me: Profile = { id: uuid(), phoneNormalized: "", displayName: "أنت", createdAt: nowIso() };

  // رحلة مع صديقين: من دفع ماذا، واستبعاد سارة من الحلوى، وقطة جاهزة للتسوية
  const trip = createEventBundle(me, {
    name: "رحلة أبها (تجربة)",
    type: "trip",
    baseCurrency: "SAR",
    startDate: isoDay(14),
    endDate: isoDay(17),
    budgetMode: "top_down",
    totalBudget: 6000,
    contingencyPercent: 10,
  });
  const mine = trip.participants[0];
  const khalid = createParticipant(trip.event.id, { displayName: "خالد" });
  const sara = createParticipant(trip.event.id, { displayName: "سارة" });
  trip.participants.push(khalid, sara);
  const cat = (k: string) => trip.categories.find((c) => c.key === k)?.key ?? trip.categories[0].key;
  trip.items = [
    createItem(trip.event, { title: "تذاكر الطيران", categoryKey: cat("transport"), plannedAmount: 2100, actualAmount: 1980, status: "paid", paidByParticipantId: mine.id }),
    createItem(trip.event, { title: "الشاليه ثلاث ليالٍ", categoryKey: cat("lodging"), plannedAmount: 2400, actualAmount: 2550, status: "paid", paidByParticipantId: khalid.id }),
    createItem(trip.event, { title: "عشاء أول ليلة", categoryKey: cat("food"), plannedAmount: 300, actualAmount: 240, status: "paid", paidByParticipantId: sara.id }),
    createItem(trip.event, { title: "حلى", categoryKey: cat("food"), plannedAmount: 60, actualAmount: 60, status: "paid", paidByParticipantId: mine.id, excludedParticipantIds: [sara.id] }),
    createItem(trip.event, { title: "تلفريك السودة", categoryKey: cat("activities"), plannedAmount: 450, actualAmount: null, status: "planned", dueDate: isoDay(15) }),
  ];

  // مشروع صغير بمراحل ودفعات
  const project = createEventBundle(me, { name: "ملحق البيت (تجربة)", type: "project", baseCurrency: "SAR", budgetMode: "top_down", totalBudget: 85000 });
  const phase = (title: string, status: "pending" | "active" | "done") => ({ id: uuid(), title, status });
  const phases = [phase("الأساسات", "done"), phase("العظم", "active"), phase("التشطيب", "pending")];
  project.event.phases = phases;
  const pk = project.categories[0].key;
  const owner = project.participants[0];
  project.items = [
    createItem(project.event, { title: "دفعة المقاول الأولى", categoryKey: pk, phaseId: phases[0].id, plannedAmount: 20000, actualAmount: 20000, status: "paid", paidByParticipantId: owner.id, vendor: "مؤسسة البناء (مثال)" }),
    createItem(project.event, { title: "حديد وخرسانة", categoryKey: pk, phaseId: phases[1].id, plannedAmount: 18000, actualAmount: 19350, status: "paid", paidByParticipantId: owner.id }),
    createItem(project.event, { title: "دفعة المقاول الثانية", categoryKey: pk, phaseId: phases[1].id, plannedAmount: 20000, actualAmount: null, status: "booked", dueDate: isoDay(10) }),
    createItem(project.event, { title: "بلاط ودهان", categoryKey: pk, phaseId: phases[2].id, plannedAmount: 15000, actualAmount: null, status: "planned" }),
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
