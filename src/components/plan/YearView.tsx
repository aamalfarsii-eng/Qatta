"use client";

import { useState } from "react";
import { pocketBalance, yearSummary } from "@/lib/plan";
import { formatMonth } from "@/lib/monthly";
import { Badge, Card, cx } from "../ui";
import type { PlanCtx } from "./PlanHome";

export function YearView({ ctx }: { ctx: PlanCtx }) {
  const { plan, money } = ctx;
  const [year, setYear] = useState(() => Number(ctx.monthKey.slice(0, 4)));
  const y = yearSummary(plan, year);
  const max = Math.max(1, ...y.rows.map((r) => Math.max(r.income, r.spent)));
  const saved = plan.pockets.filter((p) => !p.ownerId || p.ownerId === ctx.meId).reduce((a, p) => a + pocketBalance(plan, p.id), 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button className="press grid size-9 place-items-center rounded-full bg-sand-100 text-lg" aria-label="السنة السابقة" onClick={() => setYear(year - 1)}>
          ›
        </button>
        <p className="num font-display text-2xl font-bold text-teal-900">{year}</p>
        <button className="press grid size-9 place-items-center rounded-full bg-sand-100 text-lg" aria-label="السنة التالية" onClick={() => setYear(year + 1)}>
          ‹
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {[
          ["الدخل", y.income, "text-teal-900"],
          ["المصروف", y.spent, "text-ink-900"],
          ["للجيوب", y.saved, "text-save-600"],
        ].map(([label, v, cls]) => (
          <Card key={label as string} className="p-3 text-center">
            <p className="text-[11px] text-ink-500">{label}</p>
            <p className={cx("num mt-0.5 text-sm font-bold", cls as string)}>{money(v as number)}</p>
          </Card>
        ))}
      </div>

      {y.rows.length === 0 ? (
        <Card className="p-6 text-center text-sm text-ink-500">ما فيه شهور مسجلة في {year}.</Card>
      ) : (
        <Card className="p-4">
          <div className="mb-3 flex items-center gap-4 text-[11px] text-ink-500">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-teal-700" /> الدخل
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-saffron-500" /> المصروف
            </span>
          </div>
          <ul className="space-y-3">
            {y.rows.map((r) => (
              <li key={r.key}>
                <button className="w-full text-right" onClick={() => {
                    ctx.setMonthKey(r.key);
                    ctx.setTab("month");
                  }}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold">
                      {formatMonth(r.key)} {r.closed && <Badge tone="teal">مقفل</Badge>}
                    </span>
                    <span className={cx("num text-xs font-bold", r.remaining < 0 ? "text-over-600" : "text-ink-700")}>{money(r.remaining)}</span>
                  </div>
                  <div className="mt-1 space-y-1">
                    <span className="bar-fill block h-1.5 rounded-full bg-teal-700" style={{ width: `${(r.income / max) * 100}%` }} />
                    <span className="bar-fill block h-1.5 rounded-full bg-saffron-500" style={{ width: `${(r.spent / max) * 100}%` }} />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="flex items-center justify-between p-4">
        <div>
          <p className="text-xs text-ink-500">مجموع جيوبك الآن</p>
          <p className="num font-display text-2xl font-bold text-teal-900">{money(saved)}</p>
        </div>
        <button className="text-xs font-semibold text-teal-700 underline underline-offset-4" onClick={() => ctx.setTab("pockets")}>
          الجيوب
        </button>
      </Card>
    </div>
  );
}
