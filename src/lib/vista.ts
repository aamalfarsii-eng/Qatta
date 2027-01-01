// ما يقوله مشهد القسم: كم نورًا يبقى مضاء، وأي مرحلة من المبنى تظهر. الرسم في components/visual/Vista

import type { EventBundle, EventType } from "../types/budget.ts";
import { computeTransfers } from "./accounting.ts";

/** أدوار مبنى المشروع المكتملة من ستة. السادس لا يكتمل إلا مع ١٠٠٪ */
export const STOREYS = 6;
export const storeys = (progress: number) => Math.floor((Math.max(0, Math.min(100, progress)) * STOREYS) / 100 + 1e-6);

/** بيت المصاريف المشتركة مرسوم بأربعة أحجام، نختار أصغر واحد يكفي أهله */
export const rooms = (people: number) => [4, 6, 9].find((n) => people <= n) ?? 12;

/** مشهد كل نوع: المصروف المشترك بيت بغرف، والمشروع القائم محل مفتوح، والباقي باسم نوعه */
export type VistaKind = "trip" | "party" | "birthday" | "occasion" | "month" | "flat" | "shop" | "build";
export const vistaOf = (type: EventType, running = false): VistaKind => (type === "project" ? (running ? "shop" : "build") : type === "monthly" ? "flat" : type);

/** أنوار المحل: الرابح نصفها على الأقل ويزيد مع هامشه، والخسران ينطفئ. وقبل أي حركة يبقى منوّرًا */
export const shopLights = (income: number, expenses: number) =>
  expenses > income + 0.004 ? 0 : income > 0 ? 0.5 + 0.5 * (1 - expenses / income) : 1;

/** كم نورً يبقى مضاء: ما دام فيه باقٍ يبقى واحد على الأقل */
export const lampsLeft = (left: number, total: number) => (left <= 0 ? 0 : Math.max(1, Math.round(Math.min(1, left) * total)));

/** أهل البيت المشترك: من عليه تحويل ينطفئ شباكه */
export function residents(bundle: EventBundle): { name: string; clear: boolean }[] {
  if (bundle.event.type !== "monthly") return [];
  const owes = new Set(computeTransfers(bundle).map((t) => t.fromParticipantId));
  return bundle.participants.filter((p) => !p.removedAt).map((p) => ({ name: p.displayName, clear: !owes.has(p.id) }));
}
