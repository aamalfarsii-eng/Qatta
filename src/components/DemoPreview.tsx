"use client";

import { useState } from "react";
import { invoiceQuery } from "@/lib/bills";
import { t } from "@/lib/i18n";
import { formatAmount, formatMoney } from "@/lib/format";
import { formatMonth, monthKeyOf } from "@/lib/monthly";
import { SpendingPreview } from "./plan/SpendingPreview";
import { MonthDial } from "./plan/MonthDial";

const invoices: { title: string; number: string; date: string; lines: [string, number][] }[] = [
  { title: "متجر المنزل", number: "001", date:"2026-12-18", lines: [["غلاية", 140], ["أكواب", 60]] },
  { title: "سوق الحي", number: "002", date:"2026-12-24", lines: [["فاكهة", 35], ["خضار", 45], ["خبز", 10]] },
];
const money = (amount: number) => formatMoney(amount, "SAR");

export default function DemoPreview({ kind }: { kind: "home" | "bills" }) {
  const [query, setQuery] = useState("");
  const [groceries, setGroceries] = useState(1200);
  const matchQuery = invoiceQuery(query);
  const matches = invoices.filter(i => matchQuery([
    i.number, i.date, i.title, t(i.title), String(i.lines.reduce((sum, [,price]) => sum + price, 0)),
    ...i.lines.flatMap(([name,price]) => [name,t(name),String(price)]),
  ]));
  return (
    <section className="space-y-4 rounded-2xl bg-surface p-4 text-ink-900">
      <p className="text-sm text-ink-700">مثال تفاعلي ببيانات افتراضية. لا يُحفظ أي تغيير هنا.</p>
      {kind === "home" ? (
        <>
          <MonthDial
            of="demo"
            title={formatMonth(monthKeyOf())}
            days={30}
            today={12}
            label="المتبقي الآن"
            value={money(4500 - groceries)}
            over={groceries > 4500}
            pct={Math.min(100, ((3500 + groceries) / 8000) * 100)}
            tiles={[{ label: "الدخل", value: formatAmount(8000, "SAR") }, { label: "الإيجار والفواتير", value: formatAmount(3500, "SAR") }, { label: "المصروف", value: formatAmount(3500 + groceries, "SAR") }]}
          />
          <p className="text-sm text-ink-700">مثال بافتراض هدف ادخار 1000 ريال وبقاء 15 يومًا للراتب</p>
          <SpendingPreview balance={4500-groceries} fixed={0} saving={1000} currency="SAR" days={15} payday/>
          <h2 className="title-md">ميزانية البيت لهذا الشهر</h2>
          <p>الدخل {money(8000)}</p>
          <p>الإيجار والفواتير {money(3500)}</p>
          <label className="block">حرّك المؤشر لتغيير مصروف المقاضي ({money(groceries)})
            <input className="block h-11 w-full" type="range" min={500} max={5000} step={100} value={groceries}
              onChange={e => setGroceries(Number(e.target.value))} />
          </label>
          <output className="block font-bold">{groceries > 4500 ? "العجز" : "المتبقي"} {money(Math.abs(4500 - groceries))}</output>
        </>
      ) : (
        <>
          <label className="block">ابحث بالمتجر أو الصنف أو الرقم أو المبلغ أو التاريخ
            <input type="search" className="mt-2 block min-h-11 w-full rounded-xl border border-sand-200 bg-surface px-3"
              value={query} onChange={e => setQuery(e.target.value)} placeholder="مثلاً غلاية" />
          </label>
          {!matches.length && <p role="status">لا توجد فاتورة مطابقة. جرّب اسمًا آخر.</p>}
          {matches.map(i => (
            <details key={i.number} className="rounded-xl bg-sand-50 p-3">
              <summary className="min-h-11 cursor-pointer font-semibold">{i.number} · {i.title} · {money(i.lines.reduce<number>((sum, [,price]) => sum + price, 0))}</summary>
              <time dir="ltr" className="text-sm text-ink-700">{i.date}</time>
              {i.lines.map(([name,price]) => <p key={name}>{name} · {money(price)}</p>)}
            </details>
          ))}
          <p className="text-sm">أنشئ حسابًا لرفع فواتيرك وحفظها.</p>
        </>
      )}
    </section>
  );
}
