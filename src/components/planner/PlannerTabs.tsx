"use client";

// شاشة المساعد: أداتان منفصلتان، تظهر واحدة فقط حتى لا يُظن أن التوزيع التقريبي تكملة لخطة السفر

import { useState, type ReactNode } from "react";
import { Segmented } from "../ui";

export function PlannerTabs({ quickOnly, full, quick, children }: { quickOnly: boolean; full: ReactNode; quick: ReactNode; children?: ReactNode }) {
  const [tool, setTool] = useState<"full" | "quick">(quickOnly ? "quick" : "full");
  return (
    <div className="space-y-4">
      {quickOnly ? (
        <p className="rounded-xl bg-sand-50 p-3 text-sm text-ink-700">الخطة الكاملة بأسعار من الويب تحتاج حسابًا. جرّب التوزيع التقريبي هنا دون اتصال.</p>
      ) : (
        <Segmented className="w-full" value={tool} onChange={setTool} options={[{ value: "full", label: "خطة سفر كاملة" }, { value: "quick", label: "توزيع تقريبي" }]} />
      )}
      {/* تبقى الأداة الأخرى محمّلة حتى لا تضيع خطة لم تُعتمد عند التنقل بينهما */}
      {!quickOnly && <div hidden={tool !== "full"}>{full}</div>}
      <div hidden={tool !== "quick"}>{quick}</div>
      {children}
    </div>
  );
}
