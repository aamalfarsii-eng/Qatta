"use client";

// المشروع القائم: دخل ومصاريف وصافي كل شهر، بدل متابعة مراحل البناء
import { fit } from "@/lib/fit";
import { useRef, useState } from "react";
import type { EventBundle, ExpenseItem } from "@/types/budget";
import { itemActualBase, itemPlannedBase } from "@/lib/accounting";
import { addRecurring, dayInMonth, entryDate, firstMonth, missingRecurring, monthLedger, netHistory, netTotals } from "@/lib/income";
import { addMonths, formatMonth, monthKeyOf } from "@/lib/monthly";
import { formatAmount, formatDate, formatMoney } from "@/lib/format";
import { nowIso } from "@/lib/ids";
import { today } from "@/lib/project";
import { Chevron } from "../Scene";
import { Icon } from "../Icon";
import { ask, tell } from "@/lib/dialog";
import { Button, Card, DeleteIcon, cx } from "../ui";

type Kind = "income" | "expense";

export function RunningBoard({ bundle, readOnly, meId, onChange, onEntry, notify }: {
  bundle: EventBundle;
  readOnly: boolean;
  meId?: string | null;
  onChange: (b: EventBundle) => void;
  /** يفتح نموذج الدخل أو المصروف: سجل موجود، أو جديد بتاريخ */
  onEntry: (kind: Kind, at: { item: ExpenseItem } | { date: string }) => void;
  notify: (msg: string) => void;
}) {
  // التأكيد ينتظر، وقد يصل تعديل من غيري في الأثناء: نحذف من آخر نسخة
  const latest = useRef(bundle);
  latest.current = bundle;
  const now = monthKeyOf();
  const [picked, setPicked] = useState(now);
  const cur = bundle.event.baseCurrency;
  const m = monthLedger(bundle, picked);
  const months = netHistory(bundle, picked < addMonths(now, -5) ? addMonths(picked, 5) : now);
  const all = netTotals(bundle);
  const back = Math.max(0, Math.min(all.net, all.build));
  const backPct = all.build > 0 ? Math.floor((back / all.build) * 100) : 0;
  const top = Math.max(1, ...months.flatMap((x) => [x.income, x.expenses]));
  const missing = readOnly ? [] : missingRecurring(bundle, picked);
  const canBack = picked > firstMonth(bundle, now);
  const day = Number(today().slice(8, 10));
  const newDate = picked === now ? today() : dayInMonth(picked, day);

  const settle = (kind: Kind, item: ExpenseItem) => {
    const done: ExpenseItem = { ...item, status: "paid", actualAmount: item.plannedAmount, paidByParticipantId: item.paidByParticipantId ?? meId ?? null, updatedAt: nowIso() };
    const put = (list: ExpenseItem[]) => list.map((i) => (i.id === item.id ? done : i));
    onChange(kind === "income" ? { ...bundle, income: put(bundle.income ?? []) } : { ...bundle, items: put(bundle.items) });
    notify(kind === "income" ? "سُجّل الاستلام" : "سُجّل الدفع");
  };

  const remove = async (kind: Kind, item: ExpenseItem) => {
    if (!(await ask(`حذف «${item.title}»؟ يطلع مبلغه من الحساب، ولا يمكن إرجاعه.`))) return;
    const drop = (list: ExpenseItem[]) => list.filter((i) => i.id !== item.id);
    const now = latest.current;
    onChange(kind === "income" ? { ...now, income: drop(now.income ?? []) } : { ...now, items: drop(now.items) });
    notify(kind === "income" ? "حُذف الدخل" : "حُذف البند");
  };

  const row = (kind: Kind, item: ExpenseItem, waiting = false) => {
    const value = (waiting ? null : itemActualBase(item, cur)) ?? itemPlannedBase(item, cur);
    const plus = kind === "income" ? value >= 0 : value < 0;
    return (
      <li key={item.id} data-item={item.id} className="flex items-center gap-2 py-1">
        <button type="button" disabled={readOnly} onClick={() => onEntry(kind, { item })} className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-3 py-1.5 text-start">
          <span className="min-w-0">
            <b className="block truncate text-sm" translate="no">{item.title}</b>
            <span className="block truncate text-xs text-ink-500">
              <span>{kind === "income" ? "دخل" : "مصروف"}</span> · <bdi>{formatDate(entryDate(item))}</bdi>
              {item.vendor && <> · <bdi translate="no">{item.vendor}</bdi></>}
              {item.recurring && <> · <span>كل شهر</span></>}
            </span>
          </span>
          <bdi dir="ltr" className={cx("num shrink-0 text-sm font-bold", waiting ? "text-ink-500" : plus ? "n-up" : "n-down")}>
            {plus ? "+" : "−"}{formatAmount(Math.abs(value), cur)}
          </bdi>
        </button>
        {waiting && !readOnly && item.plannedAmount > 0 && (
          <Button size="sm" variant="secondary" onClick={() => settle(kind, item)}>{kind === "income" ? "استلمته" : "دفعته"}</Button>
        )}
        {!readOnly && <DeleteIcon name={item.title} onClick={() => void remove(kind, item)} className="-me-2 -ms-1" />}
      </li>
    );
  };

  const [exporting, setExporting] = useState(false);
  const excel = async () => {
    setExporting(true);
    try {
      const [{ projectWorkbook }, { projectReport }] = await Promise.all([import("@/lib/projectWorkbook"), import("@/lib/projectReport")]);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([new Uint8Array(projectWorkbook(bundle, projectReport(bundle)))], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      link.download = `${bundle.event.name} ${today()}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch {
      void tell("تعذر إنشاء ملف Excel. تحقق من الاتصال وأعد المحاولة.");
    } finally {
      setExporting(false);
    }
  };

  const arrow = (to: "start" | "end", label: string, ok: boolean, go: string) => (
    <button type="button" aria-label={label} disabled={!ok} onClick={() => setPicked(go)} className="press grid size-11 shrink-0 place-items-center rounded-full text-ink-700 hover:bg-sand-100 disabled:opacity-25">
      <Chevron to={to} />
    </button>
  );

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex items-center justify-between">
          {arrow("start", "الشهر السابق", canBack, addMonths(picked, -1))}
          <h2 className="font-display text-lg font-bold">{formatMonth(picked)}</h2>
          {arrow("end", "الشهر التالي", picked < now, addMonths(picked, 1))}
        </div>
        <div className="py-3 text-center" aria-live="polite">
          <p className="text-xs text-ink-500">{m.net < 0 ? "خسارة الشهر" : "صافي الشهر"}</p>
          <p className={cx("num text-3xl font-bold", m.net < 0 ? "n-down" : m.net > 0 ? "n-up" : "text-ink-900")}>{formatMoney(Math.abs(m.net), cur)}</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {([["الدخل", m.income, "n-up"], ["المصاريف", m.expenses, "n-down"]] as const).map(([label, value, tone]) => (
            <div key={label} className="fit-box min-w-0 rounded-2xl bg-sand-50 p-3">
              <p className="text-xs text-ink-500">{label}</p>
              <p style={fit(formatMoney(value, cur))} className={cx("num fit text-base font-bold [--max:1.1rem]", value > 0 && tone)}>{formatMoney(value, cur)}</p>
            </div>
          ))}
        </div>
        {!readOnly && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button onClick={() => onEntry("income", { date: newDate })}><Icon name="plus" size={16} /> دخل</Button>
            <Button variant="secondary" onClick={() => onEntry("expense", { date: newDate })}><Icon name="plus" size={16} /> مصروف</Button>
          </div>
        )}
      </Card>

      {all.build > 0 && (
        <Card className="p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="font-bold">كم رجع من كلفة البناء؟</h3>
            <b className="num text-lg text-teal-900">{backPct}٪</b>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-teal-900/[0.07]" role="progressbar" aria-valuenow={backPct} aria-valuemin={0} aria-valuemax={100} aria-label="كم رجع من كلفة البناء؟">
            <div className="bar-fill bar-in h-full rounded-full" style={{ width: `${backPct}%` }} />
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            {([["كلفة البناء", all.build], ["رجع لك", back], ["الباقي", Math.max(0, all.build - back)]] as const).map(([label, value]) => (
              <div key={label} className="fit-box min-w-0">
                <p className="text-xs text-ink-500">{label}</p>
                <p style={fit(formatAmount(value, cur))} className="num fit font-bold [--max:0.95rem]">{formatAmount(value, cur)}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-500">يُحسب من صافي كل الشهور. كلفة البناء لا تنقص من صافي الشهر.</p>
        </Card>
      )}

      {missing.length > 0 && (
        <Card className="flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="text-sm font-bold">المتكرر من الشهور السابقة</p>
            <p className="truncate text-xs text-ink-500" translate="no">{missing.map((x) => x.item.title).join("، ")}</p>
          </div>
          <Button size="sm" onClick={() => { onChange(addRecurring(bundle, picked)); notify("أُضيف المتكرر، أكّد كل مبلغ عند استلامه أو دفعه"); }}>أضفه للشهر</Button>
        </Card>
      )}

      {m.pending.length > 0 && (
        <Card className="p-4">
          <h3 className="font-bold">بانتظار الاستلام أو الدفع</h3>
          <p className="text-xs text-ink-500">لا تدخل في الصافي حتى تؤكدها.</p>
          <ul className="mt-1 divide-y divide-sand-100">{m.pending.map((e) => row(e.kind, e.item, true))}</ul>
        </Card>
      )}

      <Card className="p-4">
        <h3 className="font-bold">حركات الشهر</h3>
        {m.entries.length ? (
          <ul className="mt-1 divide-y divide-sand-100">{m.entries.map((e) => row(e.kind, e.item))}</ul>
        ) : (
          <p className="py-4 text-center text-sm text-ink-500">ما فيه دخل أو مصاريف مسجلة في هذا الشهر.</p>
        )}
      </Card>

      {months.some((x) => x.income || x.expenses) && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h3 className="font-bold">آخر 6 شهور</h3>
            <p className="flex gap-3 text-xs text-ink-700">
              <span className="inline-flex items-center gap-1.5"><i aria-hidden className="dot-in" />الدخل <b className="num">{formatAmount(m.income, cur)}</b></span>
              <span className="inline-flex items-center gap-1.5"><i aria-hidden className="dot-out" />المصاريف <b className="num">{formatAmount(m.expenses, cur)}</b></span>
            </p>
          </div>
          <div className="tubes">
            {months.map((x) => (
              <button key={x.key} type="button" onClick={() => setPicked(x.key)} aria-current={x.key === picked ? "true" : undefined}
                aria-label={`${formatMonth(x.key)}: ${formatMoney(x.net, cur)}`} className="press">
                <span aria-hidden className="tube-pair">
                  <span className="tube"><i className="tube-in" style={{ height: `${x.income > 0 ? Math.max(9, (x.income / top) * 100) : 0}%` }} /></span>
                  <span className="tube"><i className="tube-out" style={{ height: `${x.expenses > 0 ? Math.max(9, (x.expenses / top) * 100) : 0}%` }} /></span>
                </span>
                <span className="mt-2 block text-center text-2xs">{formatMonth(x.key).split(" ")[0]}</span>
              </button>
            ))}
          </div>
        </Card>
      )}

      {(all.income > 0 || all.expenses > 0) && (
        <Button variant="secondary" className="w-full" disabled={exporting} onClick={excel}><Icon name="grid" size={16} /> {exporting ? "جارٍ التجهيز…" : "تقرير Excel"}</Button>
      )}
    </div>
  );
}
