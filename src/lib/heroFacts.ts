import type { EventSummary } from "../types/budget.ts";
import { daysLabel, focusFigure, runningFigure, whenLabel } from "./heroStats.ts";
import { formatMoney } from "./format.ts";
import { t } from "./i18n.ts";

export type Scene = "build" | "shop" | "trip" | "party" | "home";
/** ما يقوله حصّوله وما يرسمه المشهد: fill من 0 إلى 1 (إنجاز المشروع، قرب الموعد، أو ما بقي من الدخل) */
export interface HeroStory { scene: Scene; fill: number; facts: string[]; worry?: boolean }

const DAY = 86400000;
const clamp = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));

/** الاسم الأول، ومعه تاليه في الأسماء المركبة مثل «عبد الله» و«أبو فهد» */
export function firstName(full: string): string {
  const w = full.trim().split(/\s+/);
  return /^(عبد|أبو|ابو|أم|ام|بن)$/.test(w[0]) && w[1] ? `${w[0]} ${w[1]}` : w[0];
}

export const greeting = (hour: number) => (hour >= 4 && hour < 12 ? "صباح الخير" : "مساء الخير");

/** قصة الحدث أو المشروع المعروض. الأهم أولًا، وكل سطر من أرقامه الفعلية */
export function eventStory(e: EventSummary, today: string): HeroStory {
  const st = e.projectStats;
  const facts: string[] = [];
  if (st?.restricted) {
    if (st.late) facts.push(t("مهام متأخرة: {n}", { n: st.late }));
    facts.push(t("مهامك وصلت {n}٪", { n: st.progress }));
    return { scene: "build", fill: clamp(st.progress / 100), facts, worry: st.late > 0 };
  }
  const run = e.running;
  const f = run ? runningFigure(run) : focusFigure(e);
  const sum = formatMoney(f.amount, e.baseCurrency);
  if (e.due?.overdue) facts.push(t("دفعات متأخرة: {n}", { n: e.due.overdue }));
  if (e.unsettled) facts.push(t("تحويلات باقية: {n}", { n: e.unsettled }));
  if (run) facts.push(t(f.kind === "over" ? "خسارة هذا الشهر {a}" : "صافي هذا الشهر {a}", { a: sum }));
  else if (f.kind === "over") facts.push(t("تجاوزت الميزانية بـ {a}", { a: sum }));
  if (e.due?.soon) facts.push(t("دفعات خلال 7 أيام: {n}", { n: e.due.soon }));
  if (st && !run) facts.push(t("المشروع وصل {n}٪", { n: st.progress }));
  const when = e.type === "monthly" || st || e.archivedAt ? null : whenLabel(e, today);
  if (when === "الآن") facts.push(t("يومكم اليوم، استمتعوا"));
  else if (when && e.startDate! > today) facts.push(t("موعدكم {w}", { w: t(when) }));
  if (!run && f.kind === "left") facts.push(t("باقي لك {a}", { a: sum }));
  if (!run && f.kind === "spent") facts.push(f.amount > 0 ? t("صرفتوا حتى الآن {a}", { a: sum }) : t("جاهز نبدأ التسجيل"));
  const worry = !!e.due?.overdue || f.kind === "over";
  if (run) return { scene: "shop", fill: clamp(1 - f.pct / 100), facts, worry };
  if (st || e.type === "project") return { scene: "build", fill: clamp((st?.progress ?? 0) / 100), facts, worry };
  if (e.type === "monthly") return { scene: "home", fill: f.kind === "left" ? clamp(1 - f.pct / 100) : 0, facts, worry };
  const days = e.startDate && e.startDate > today ? Math.round((Date.parse(e.startDate) - Date.parse(today)) / DAY) : e.startDate ? 0 : 30;
  return { scene: e.type === "trip" ? "trip" : "party", fill: clamp(1 - days / 30), facts, worry };
}

/** قصة شهر البيت. daysLeft فقط للشهر الجاري */
export function houseStory(m: { remaining: number; income: number; money: string; daysLeft: number | null }): HeroStory {
  const facts = [t(m.remaining < 0 ? "تجاوزت الميزانية بـ {a}" : "باقي لك {a}", { a: m.money })];
  if (m.income > 0 && m.remaining >= 0) facts.push(t("بقي {n}٪ من دخل الشهر", { n: Math.round(clamp(m.remaining / m.income) * 100) }));
  if (m.daysLeft != null) facts.push(m.daysLeft > 0 ? t("نهاية الشهر {w}", { w: t(daysLabel(m.daysLeft)) }) : t("اليوم آخر يوم في الشهر"));
  return { scene: "home", fill: m.income > 0 ? clamp(m.remaining / m.income) : 0, facts, worry: m.remaining < 0 };
}
