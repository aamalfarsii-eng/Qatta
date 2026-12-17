"use client";

import { useState } from "react";
import type { EventBundle, ExpenseItem, PaymentMilestone } from "@/types/budget";
import { computeMilestones, monthlySavingsPlan } from "@/lib/accounting";
import { formatDate, formatMoney } from "@/lib/format";
import { Badge, Card, cx } from "../ui";

function daysUntil(iso: string, today = new Date()): number {
  const d = new Date(iso + "T00:00:00").getTime();
  return Math.round((d - new Date(today.toDateString()).getTime()) / 86_400_000);
}

function whenLabel(m: PaymentMilestone): { text: string; tone: "over" | "saffron" | "neutral" } {
  if (!m.dueDate) return { text: "بدون موعد", tone: "neutral" };
  const d = daysUntil(m.dueDate);
  if (d < 0) return { text: `متأخر ${-d} يوم`, tone: "over" };
  if (d === 0) return { text: "اليوم", tone: "over" };
  if (d === 1) return { text: "بكرة", tone: "saffron" };
  if (d <= 14) return { text: `بعد ${d} يوم`, tone: "saffron" };
  return { text: formatDate(m.dueDate), tone: "neutral" };
}

/**
 * المدفوعات القادمة: بطاقة مختصرة داخل الميزانية (بدل تبويب مستقل).
 * تظهر فقط إن وُجد مبلغ متبقٍ، وتعرض الأقرب أولاً مع خطة ادخار شهرية حتى موعد المناسبة.
 */
export function UpcomingPayments({ bundle, onOpenItem }: { bundle: EventBundle; onOpenItem?: (item: ExpenseItem) => void }) {
  const [all, setAll] = useState(false);
  const cur = bundle.event.baseCurrency;
  const milestones = computeMilestones(bundle)
    .filter((m) => m.remainingBase > 0)
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
  if (milestones.length === 0) return null;

  const plan = monthlySavingsPlan(bundle);
  const startsLater = bundle.event.startDate ? daysUntil(bundle.event.startDate) > 0 : false;
  const totalLeft = milestones.reduce((a, m) => a + m.remainingBase, 0);
  const monthly = Math.round((totalLeft / Math.max(1, plan.months)) * 100) / 100;
  const shown = all ? milestones : milestones.slice(0, 3);

  return (
    <Card className="overflow-hidden">
      <div className="flex items-end justify-between gap-3 px-4 pb-2 pt-3.5">
        <div>
          <p className="font-bold">المدفوعات القادمة</p>
          <p className="text-xs text-ink-500">
            باقي <b className="num text-ink-700">{formatMoney(totalLeft, cur)}</b> {`على ${milestones.length} بند`}
          </p>
        </div>
        {startsLater && plan.months > 1 && monthly > 0 && (
          <div className="rounded-[14px] bg-teal-50 px-3 py-1.5 text-left">
            <p className="text-2xs text-ink-500">وفّر شهرياً لمدة {plan.months} أشهر</p>
            <p className="num text-sm font-bold text-teal-800">{formatMoney(monthly, cur)}</p>
          </div>
        )}
      </div>
      <ul className="divide-y divide-sand-100">
        {shown.map((m) => {
          const w = whenLabel(m);
          const item = bundle.items.find((i) => i.id === m.itemId);
          return (
            <li key={m.itemId}>
              <button
                onClick={() => item && onOpenItem?.(item)}
                className="press flex w-full items-center justify-between gap-3 px-4 py-2.5 text-start hover:bg-surface/60"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{m.title}</span>
                  <Badge tone={w.tone} className="mt-0.5">
                    {w.text}
                  </Badge>
                </span>
                <span className="num shrink-0 text-sm font-bold">{formatMoney(m.remainingBase, cur)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {milestones.length > 3 && (
        <button onClick={() => setAll((v) => !v)} className={cx("w-full border-t border-sand-100 py-2 text-xs font-semibold text-teal-700 hover:bg-surface/60")}>
          {all ? "عرض أقل" : `عرض الكل (${milestones.length})`}
        </button>
      )}
    </Card>
  );
}
