// إنشاء كيانات جديدة بقيم افتراضية سليمة

import type {
  BudgetCategory,
  BudgetEvent,
  EventBundle,
  EventType,
  ExpenseItem,
  Participant,
  Profile,
  CategoryKey,
} from "../types/budget.ts";
import { CATEGORY_KEYS, CATEGORY_LABELS, DEFAULT_RATES_TO_SAR } from "../types/budget.ts";
import { nowIso, shareToken, uuid } from "./ids.ts";
import { monthKeyOf, newMonth } from "./monthly.ts";

export interface NewEventInput {
  name: string;
  type: EventType;
  baseCurrency?: string;
  startDate?: string | null;
  endDate?: string | null;
  budgetMode?: "top_down" | "bottom_up";
  totalBudget?: number;
  contingencyPercent?: number;
  /** مشروع قائم: يسجّل الدخل والمصاريف بدل مراحل البناء */
  running?: boolean;
  /** بنود مبدئية تُضاف مع الإنشاء (الاسم والمبلغ المخطط) */
  items?: { title: string; plannedAmount: number }[];
  /** مشاركون يُضافون مع الإنشاء: الاسم، ورقم جوال مطبّع اختياري */
  participants?: { name: string; phoneNormalized?: string | null }[];
}

export function createEventBundle(owner: Profile, input: NewEventInput): EventBundle {
  const id = uuid();
  const ts = nowIso();
  const event: BudgetEvent = {
    id,
    ownerId: owner.id,
    name: input.name.trim() || "حدث جديد",
    type: input.type,
    baseCurrency: input.baseCurrency || "SAR",
    startDate: input.startDate || null,
    endDate: input.endDate || null,
    budgetMode: input.budgetMode || "bottom_up",
    totalBudget: input.totalBudget || 0,
    contingencyPercent: input.contingencyPercent ?? 0,
    shareToken: shareToken(),
    sharePermission: "read",
    createdAt: ts,
    updatedAt: ts,
    // كما يرجع من الخادم، حتى لا يبدو المشروع الجديد معدّلًا من جهاز آخر
    ...(input.type === "project" ? { phases: [] } : {}),
    ...(input.type === "monthly" ? { months: [newMonth(monthKeyOf())] } : {}),
  };
  const occasionLabels = ["الموقع", "الديكور", "الترفيه والتصوير", "الضيافة", "التجهيزات"];
  const keys = input.type === "project" ? ["supplies" as const] : input.type === "monthly" ? MONTHLY_KEYS : CATEGORY_KEYS;
  const categories: BudgetCategory[] = keys.map((key, index) => ({
    id: uuid(),
    eventId: id,
    key,
    name:
      input.type === "project" ? "مصروفات عامة"
      : input.type === "monthly" ? MONTHLY_LABELS[key]
      : input.type === "trip" ? CATEGORY_LABELS[key]
      : occasionLabels[index],
    allocatedAmount: 0,
  }));
  const ownerParticipant: Participant = {
    id: uuid(),
    eventId: id,
    profileId: owner.id,
    displayName: owner.displayName,
    phoneNormalized: owner.phoneNormalized,
    weight: 1,
    createdAt: ts,
  };
  const firstKey = categories[0]?.key ?? "supplies";
  const items = (input.items ?? [])
    .filter((it) => it.title.trim() || it.plannedAmount > 0)
    .map((it) =>
      createItem(event, {
        title: it.title.trim() || "بند",
        categoryKey: firstKey,
        plannedAmount: Math.max(0, it.plannedAmount || 0),
        ...(event.months?.[0] ? { monthKey: event.months[0].key } : {}),
      }),
    );
  const seen = new Set([owner.phoneNormalized].filter(Boolean) as string[]);
  const others = (input.participants ?? [])
    .filter((p) => p.name.trim() || p.phoneNormalized)
    .filter((p) => {
      if (!p.phoneNormalized) return true;
      if (seen.has(p.phoneNormalized)) return false;
      seen.add(p.phoneNormalized);
      return true;
    })
    .map((p) => createParticipant(id, { displayName: p.name, phoneNormalized: p.phoneNormalized ?? null }));
  return { event, participants: [ownerParticipant, ...others.map(p=>input.type==="project"?{...p,weight:0,projectRole:"viewer" as const}:p)], categories, items, settlements: [], ...(input.type === "project" && input.running ? { income: [] } : {}) };
}

/** تصنيفات الصندوق المشترك: الفواتير والكهرباء أولاً، فهي التصنيف الافتراضي لأي مصروف جديد */
const MONTHLY_KEYS: CategoryKey[] = ["supplies", "lodging", "activities", "food", "transport"];
const MONTHLY_LABELS: Record<string, string> = {
  supplies: "فواتير وكهرباء",
  lodging: "الإيجار والسكن",
  activities: "اشتراكات وترفيه",
  food: "مقاضي وضيافة",
  transport: "مواصلات وأخرى",
};

export function createParticipant(
  eventId: string,
  data: { displayName: string; phoneNormalized?: string | null; profileId?: string | null; weight?: number; activeFrom?: string | null },
): Participant {
  return {
    ...(data.activeFrom ? { activeFrom: data.activeFrom } : {}),
    id: uuid(),
    eventId,
    profileId: data.profileId ?? null,
    displayName: data.displayName.trim() || data.phoneNormalized || "ضيف",
    phoneNormalized: data.phoneNormalized ?? null,
    weight: data.weight ?? 1,
    createdAt: nowIso(),
  };
}

/** سعر الصرف الافتراضي من عملة البند إلى العملة الأساسية للحدث */
export function defaultRate(from: string, base: string): number {
  if (from === base) return 1;
  const f = DEFAULT_RATES_TO_SAR[from];
  const b = DEFAULT_RATES_TO_SAR[base];
  if (!f || !b) return 1;
  return Number((f / b).toFixed(8));
}

export function createItem(
  event: BudgetEvent,
  data: Partial<Omit<ExpenseItem, "id" | "eventId" | "createdAt" | "updatedAt">> & { title: string; categoryKey: CategoryKey },
): ExpenseItem {
  const ts = nowIso();
  const currency = data.currency || event.baseCurrency;
  return {
    id: uuid(),
    eventId: event.id,
    title: data.title.trim() || "بند",
    vendor: data.vendor ?? null,
    categoryKey: data.categoryKey,
    status: data.status ?? "planned",
    currency,
    exchangeRate: data.exchangeRate ?? defaultRate(currency, event.baseCurrency),
    plannedAmount: data.plannedAmount ?? 0,
    actualAmount: data.actualAmount ?? null,
    paidByParticipantId: data.paidByParticipantId ?? null,
    dueDate: data.dueDate ?? null,
    excludedParticipantIds: data.excludedParticipantIds ?? [],
    notes: data.notes ?? null,
    ...(data.contractId ? {contractId:data.contractId}:{}),
    ...(data.phaseId !== undefined ? { phaseId: data.phaseId } : {}),
    ...(data.monthKey ? { monthKey: data.monthKey } : {}),
    ...(data.recurring ? { recurring: true } : {}),
    createdAt: ts,
    updatedAt: ts,
  };
}

export function touch(bundle: EventBundle): EventBundle {
  return { ...bundle, event: { ...bundle.event, updatedAt: nowIso() } };
}


/** Copy a budget template without access rights, history, files, payments or personal data. */
export function copyEventPlan(owner:Profile,source:EventBundle,name:string){
 const e=source.event;
 if(e.ownerId!==owner.id||e.type==="monthly"||e.type==="project"||!name.trim())throw Error("لا يمكن نسخ هذه الخطة.");
 const next=createEventBundle(owner,{name,type:e.type,baseCurrency:e.baseCurrency,budgetMode:e.budgetMode,totalBudget:e.totalBudget,contingencyPercent:e.contingencyPercent});
 next.categories=source.categories.map(c=>({...c,id:uuid(),eventId:next.event.id}));
 next.items=source.items.map(i=>createItem(next.event,{categoryKey:i.categoryKey,title:i.title,plannedAmount:i.plannedAmount,currency:i.currency,exchangeRate:i.exchangeRate,status:"planned"}));
 return next;
}
