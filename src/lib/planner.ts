// مساعد التخطيط: توزيع الميزانية المتبقية على الأيام وتوليد 3 سيناريوهات

import type { BudgetEvent, CategoryKey, ExpenseItem, PlannerScenario, ScenarioKey } from "../types/budget.ts";
import { CATEGORY_LABELS } from "../types/budget.ts";
import { fromCents, round2, splitCentsByWeight, toCents } from "./accounting.ts";
import { createItem } from "./factory.ts";
import { PLANNER_NOTE } from "./suggested.ts";

interface ScenarioProfile {
  key: ScenarioKey;
  label: string;
  description: string;
  /** نسبة استخدام الميزانية المتاحة */
  spendRatio: number;
  weights: Record<CategoryKey, number>;
  titles: Record<CategoryKey, string>;
}

const PROFILES: ScenarioProfile[] = [
  {
    key: "economy",
    label: "اقتصادي",
    description: "فنادق 3 نجوم أو شقق، مواصلات عامة، فعاليات مجانية أو مخفضة، ويبقى جزء للتوفير.",
    spendRatio: 0.75,
    weights: { lodging: 0.38, food: 0.24, transport: 0.18, activities: 0.12, supplies: 0.08 },
    titles: {
      lodging: "إقامة اقتصادية (شقة / فندق 3 نجوم)",
      food: "وجبات محلية ومطاعم شعبية",
      transport: "مواصلات عامة وتنقلات",
      activities: "فعاليات مجانية وتذاكر مخفضة",
      supplies: "مصاريف متفرقة",
    },
  },
  {
    key: "balanced",
    label: "متوازن",
    description: "فندق 4 نجوم بموقع جيد، مزيج من المطاعم، تأجير سيارة أو تنقلات خاصة، وفعاليات رئيسية.",
    spendRatio: 0.9,
    weights: { lodging: 0.4, food: 0.22, transport: 0.15, activities: 0.17, supplies: 0.06 },
    titles: {
      lodging: "فندق 4 نجوم بموقع مركزي",
      food: "مطاعم متنوعة ومقاهٍ",
      transport: "تأجير سيارة / تنقلات خاصة",
      activities: "فعاليات وجولات رئيسية",
      supplies: "تسوق ومصاريف متفرقة",
    },
  },
  {
    key: "comfort",
    label: "مريح",
    description: "فندق 5 نجوم أو منتجع، مطاعم مميزة، سائق خاص، وتجارب حصرية — يستهلك كامل الميزانية.",
    spendRatio: 1,
    weights: { lodging: 0.45, food: 0.2, transport: 0.13, activities: 0.17, supplies: 0.05 },
    titles: {
      lodging: "فندق 5 نجوم / منتجع",
      food: "مطاعم مميزة وتجارب طعام",
      transport: "سائق خاص وتنقلات فاخرة",
      activities: "تجارب حصرية وتذاكر VIP",
      supplies: "تسوق وهدايا",
    },
  },
];

export interface PlannerInput {
  availableBudget: number;
  days: number;
  totalWeight: number;
  /** تصنيفات مستبعدة (مثلاً الطيران محجوز مسبقاً) */
  skipCategories?: CategoryKey[];
}

export function generateScenarios(input: PlannerInput): PlannerScenario[] {
  const days = Math.max(1, Math.round(input.days));
  const shares = Math.max(1, input.totalWeight);
  const skip = new Set(input.skipCategories ?? []);
  return PROFILES.map((p) => {
    const total = round2(Math.max(0, input.availableBudget) * p.spendRatio);
    const keys = (Object.keys(p.weights) as CategoryKey[]).filter((k) => !skip.has(k));
    const split = splitCentsByWeight(toCents(total), keys.map((k) => ({ id: k, weight: p.weights[k] })));
    const lines = keys.map((k) => {
      const amount = fromCents(split.get(k) ?? 0);
      const perDay = round2(amount / days);
      const suffix = k === "lodging" ? ` — ${days} ليالٍ تقريباً (${perDay}/ليلة)` : k === "food" ? ` — ${perDay}/يوم` : "";
      return { categoryKey: k, title: p.titles[k] + suffix, amount };
    });
    return {
      key: p.key,
      label: p.label,
      description: p.description,
      total,
      perDay: round2(total / days),
      perShare: round2(total / shares),
      lines,
    };
  });
}

/** تحويل السيناريو المختار إلى بنود مخططة داخل الحدث */
export function scenarioToItems(event: BudgetEvent, scenario: PlannerScenario): ExpenseItem[] {
  return scenario.lines
    .filter((l) => l.amount > 0)
    .map((l) =>
      createItem(event, {
        title: l.title,
        categoryKey: l.categoryKey,
        plannedAmount: l.amount,
        currency: event.baseCurrency,
        exchangeRate: 1,
        status: "planned",
        notes: `${PLANNER_NOTE} (${scenario.label}) — ${CATEGORY_LABELS[l.categoryKey]}`,
      }),
    );
}
