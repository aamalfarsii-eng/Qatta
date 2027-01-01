import type { BudgetTotals, EventBundle } from "@/types/budget";
import { netTotals } from "@/lib/income";
import { projectProgress } from "@/lib/project";
import { residents, shopLights, tripLand, tripTexts, vistaOf } from "@/lib/vista";
import { Vista } from "./Vista";

/** مشهد العنصر نفسه خلف رأس شاشته الداخلية، بأنوار تتغير مع كل بند يتسجل */
export function HeadVista({ bundle, totals }: { bundle: EventBundle; totals: BudgetTotals }) {
  const running = !!bundle.income;
  const net = running ? netTotals(bundle) : null;
  const plan = totals.plannedWithContingency;
  const left = net ? shopLights(net.income, net.expenses) : plan > 0 ? 1 - totals.actualTotal / plan : totals.actualTotal > 0 ? 0.5 : 1;
  return (
    <div className="head-vista">
      <Vista kind={vistaOf(bundle.event.type, running)} land={tripLand(tripTexts(bundle))} left={left} people={residents(bundle)} progress={100 * projectProgress(bundle.event.phases ?? [], bundle.tasks ?? [])} />
    </div>
  );
}
