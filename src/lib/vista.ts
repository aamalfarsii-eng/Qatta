// ما يقوله مشهد القسم: كم نورًا يبقى مضاء، وأي مرحلة من المبنى تظهر. الرسم في components/visual/Vista

import type { EventType } from "../types/budget.ts";

/** مبنى المشروع: من الأساسات إلى مبنى مضيء، والمكتمل وحده يظهر بلا رافعة */
export const buildStage = (progress: number) => (progress >= 100 ? 6 : progress <= 0 ? 0 : Math.min(5, 1 + Math.floor(progress / 20)));

/** مشهد كل نوع: المصروف المشترك بيت بغرف، والمشروع القائم محل مفتوح، والباقي باسم نوعه */
export type VistaKind = "trip" | "party" | "birthday" | "occasion" | "month" | "flat" | "shop" | "build";
export const vistaOf = (type: EventType, running = false): VistaKind => (type === "project" ? (running ? "shop" : "build") : type === "monthly" ? "flat" : type);

/** أنوار المحل: الرابح نصفها على الأقل ويزيد مع هامشه، والخسران ينطفئ. وقبل أي حركة يبقى منوّرًا */
export const shopLights = (income: number, expenses: number) =>
  expenses > income + 0.004 ? 0 : income > 0 ? 0.5 + 0.5 * (1 - expenses / income) : 1;

/** كم نورً يبقى مضاء: ما دام فيه باقٍ يبقى واحد على الأقل */
export const lampsLeft = (left: number, total: number) => (left <= 0 ? 0 : Math.max(1, Math.round(Math.min(1, left) * total)));
