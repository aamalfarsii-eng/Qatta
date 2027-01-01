"use client";

import { useEffect } from "react";
import type { BudgetTotals, EventBundle } from "@/types/budget";
import { netTotals } from "@/lib/income";
import { projectProgress } from "@/lib/project";
import { logMissingScenes } from "@/lib/sceneLog";
import { residents, shopLights, tripCities, tripHotels, tripPlace, vistaOf } from "@/lib/vista";
import { Vista } from "./Vista";

/** مشهد العنصر نفسه خلف رأس شاشته الداخلية، بأنوار تتغير مع كل بند يتسجل */
export function HeadVista({ bundle, totals }: { bundle: EventBundle; totals: BudgetTotals }) {
  const running = !!bundle.income;
  const net = running ? netTotals(bundle) : null;
  const plan = totals.plannedWithContingency;
  const place = tripPlace(tripCities(bundle), bundle.event.name, tripHotels(bundle));
  const isTrip = bundle.event.type === "trip";
  const missKey = isTrip ? place.missing.map((m) => m.city).join("|") : "";
  // المدن اللي ما لها رسمة تنسجل عشان نرسم الأكثر طلبًا
  useEffect(() => { if (missKey) logMissingScenes(bundle.event.id, place.missing); }, [bundle.event.id, missKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const left = net ? shopLights(net.income, net.expenses) : plan > 0 ? 1 - totals.actualTotal / plan : totals.actualTotal > 0 ? 0.5 : 1;
  return (
    <div className="head-vista">
      <Vista kind={vistaOf(bundle.event.type, running)} land={place.land} left={left} people={residents(bundle)} progress={100 * projectProgress(bundle.event.phases ?? [], bundle.tasks ?? [])} />
    </div>
  );
}
