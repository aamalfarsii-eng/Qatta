"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";
import { t } from "@/lib/i18n";
import { Card } from "../ui";

type Row = { kind: string; uses: number; failed: number; avg: number | null; min: number | null; max: number | null; total: number | null };
const NAMES: Record<string, string> = {
  travel: "خطة سفر ذكية",
  insights: "التحليل الذكي للحسابات",
  project: "تحليل مشروع",
  receipt: "قراءة فاتورة",
  expense: "قراءة مصروف",
  booking: "قراءة حجز",
  "bill-question": "سؤال عن الفواتير",
};
/** التكلفة تُسجّل بالدولار، وتُعرض بالريال */
const riyal = (usd: number | null) => (usd == null ? "—" : (usd * 3.75).toFixed(usd * 3.75 < 0.1 ? 4 : 2));

/** لوحة الأدمن: كم كلّف كل استخدام ذكي فعلًا. تختفي ما دام ملف القياس لم يُشغَّل في القاعدة */
export function AdminCosts() {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    void getSupabase()?.rpc("admin_ai_costs").then(({ data, error }) => {
      if (!error && Array.isArray(data)) setRows(data as Row[]);
    });
  }, []);
  if (!rows) return null;
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-sand-100 px-4 py-3">
        <p className="font-bold">تكلفة الميزات الذكية</p>
        <p className="mt-0.5 text-xs text-ink-500">بالريال، آخر 90 يومًا. التكلفة الفعلية عليك، لا نقاط المستخدمين.</p>
      </div>
      {!rows.length && <p className="px-4 py-6 text-center text-sm text-ink-500">ما فيه استخدام مسجل إلى الآن.</p>}
      <ul className="divide-y divide-sand-100">
        {rows.map((r) => (
          <li key={r.kind} className="px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 font-semibold">{t(NAMES[r.kind] ?? r.kind)}</p>
              <p className="shrink-0 text-xs text-ink-500">المتوسط <b className="num text-base text-ink-900">{riyal(r.avg)}</b></p>
            </div>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-500">
              <span>الاستخدامات <b className="num text-ink-700">{r.uses}</b></span>
              <span>الأقل <b className="num text-ink-700">{riyal(r.min)}</b></span>
              <span>الأعلى <b className="num text-ink-700">{riyal(r.max)}</b></span>
              <span>المجموع <b className="num text-ink-700">{riyal(r.total)}</b></span>
              {r.failed > 0 && <span>ما نجحت <b className="num text-ink-700">{r.failed}</b></span>}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
