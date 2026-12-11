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

export interface NewEventInput {
  name: string;
  type: EventType;
  baseCurrency?: string;
  startDate?: string | null;
  endDate?: string | null;
  budgetMode?: "top_down" | "bottom_up";
  totalBudget?: number;
  contingencyPercent?: number;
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
    contingencyPercent: input.contingencyPercent ?? 10,
    shareToken: shareToken(),
    sharePermission: "read",
    createdAt: ts,
    updatedAt: ts,
  };
  const occasionLabels = ["الموقع", "الديكور", "الترفيه والتصوير", "الضيافة", "التجهيزات"];
  const keys = input.type === "project" ? ["supplies" as const] : CATEGORY_KEYS;
  const categories: BudgetCategory[] = keys.map((key, index) => ({
    id: uuid(),
    eventId: id,
    key,
    name: input.type === "project" ? "مصروفات عامة" : input.type === "trip" ? CATEGORY_LABELS[key] : occasionLabels[index],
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
  return { event, participants: [ownerParticipant], categories, items: [], settlements: [] };
}

export function createParticipant(eventId: string, data: { displayName: string; phoneNormalized?: string | null; profileId?: string | null; weight?: number }): Participant {
  return {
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
  return Math.round((f / b) * 10000) / 10000;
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
    createdAt: ts,
    updatedAt: ts,
  };
}

export function touch(bundle: EventBundle): EventBundle {
  return { ...bundle, event: { ...bundle.event, updatedAt: nowIso() } };
}
