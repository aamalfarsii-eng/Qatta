"use client";

import type { EventBundle } from "@/types/budget";
import { computeMilestones, monthlySavingsPlan } from "@/lib/accounting";
import { formatDate, formatMoney } from "@/lib/format";
import { Badge, Card, EmptyState, SectionTitle } from "../ui";

/** جدولة الدفعات والالتزامات + حاسبة التقسيط الشهري حتى موعد المناسبة */
export function PaymentSchedule({ bundle }: { bundle: EventBundle }) {
  const cur = bundle.event.baseCurrency;
  const milestones = computeMilestones(bundle);
  const plan = monthlySavingsPlan(bundle);
  const totalMonthly = milestones.reduce((a, m) => a + m.monthlyInstallment, 0);

  return (
    <div className="space-y-4">
      <Card className="bg-teal-50 p-4">
        <SectionTitle hint={bundle.event.startDate ? `حتى ${formatDate(bundle.event.startDate)}` : "حدد تاريخ البداية لحساب الأشهر المتبقية"}>
          خطة الادخار الشهرية
        </SectionTitle>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-[11px] text-ink-500">المتبقي من الميزانية</p>
            <p className="num text-lg font-black">{formatMoney(plan.remaining, cur)}</p>
          </div>
          <div>
            <p className="text-[11px] text-ink-500">الأشهر المتبقية</p>
            <p className="num text-lg font-black">{plan.months}</p>
          </div>
          <div>
            <p className="text-[11px] text-ink-500">ادخار شهري</p>
            <p className="num text-lg font-black text-teal-800">{formatMoney(plan.monthly, cur)}</p>
          </div>
        </div>
      </Card>

      <div>
        <SectionTitle hint={milestones.length ? `مجموع الأقساط الشهرية حسب الاستحقاقات: ${formatMoney(totalMonthly, cur)}` : undefined}>
          الالتزامات القادمة
        </SectionTitle>
        {milestones.length === 0 ? (
          <EmptyState icon="✅" title="لا توجد التزامات متبقية">كل البنود مدفوعة أو بدون مبالغ متبقية.</EmptyState>
        ) : (
          <Card className="divide-y divide-sand-100">
            {milestones.map((m) => (
              <div key={m.itemId} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{m.title}</p>
                  <p className="text-[11px] text-ink-500">
                    {m.dueDate ? `استحقاق ${formatDate(m.dueDate)}` : "بدون تاريخ استحقاق"} · {m.monthsLeft} شهر
                    {m.overdue && (
                      <Badge tone="over" className="ms-1">
                        متأخر
                      </Badge>
                    )}
                  </p>
                </div>
                <div className="text-left">
                  <p className="num text-sm font-bold">{formatMoney(m.remainingBase, cur)}</p>
                  <p className="num text-[11px] text-teal-700">{formatMoney(m.monthlyInstallment, cur)} / شهر</p>
                </div>
              </div>
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}
