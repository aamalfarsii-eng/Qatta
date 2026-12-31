"use client";

import { useRef, useState } from "react";
import type { BudgetEvent, ParsedExpense } from "@/types/budget";
import { CATEGORY_ICONS, CATEGORY_LABELS } from "@/types/budget";
import { defaultRate } from "@/lib/factory";
import { formatDate, formatMoney } from "@/lib/format";
import { parseExpenseText } from "@/lib/parseExpense";
import type { ItemDraft } from "../budget/ItemForm";
import { Badge, Button, Card, SectionTitle, Segmented, cx } from "../ui";
import { IconChip } from "../Icon";
import { langHeaders } from "@/lib/i18n";
import { getSupabase } from "@/lib/supabase";
import { tellSpent } from "@/lib/points";
import { PointsCost } from "../points/Points";


/** pasted: نص قرأناه من الحافظة. نستخرجه على الجهاز فورًا، ولا يُرسل لخادم إلا إذا ضغط «تحليل واستخراج» */
export function SmartImport({ event, onUse, pasted = "" }: { event: Pick<BudgetEvent, "baseCurrency">; onUse: (draft: ItemDraft) => void; pasted?: string }) {
  const [text, setText] = useState(pasted);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found] = useState(() => { const r = pasted.trim() ? parseExpenseText(pasted) : null; return r?.amount != null ? r : null; });
  const [warning, setWarning] = useState<string | null>(found ? "تم التحليل محلياً على الجهاز" : null);
  const [result, setResult] = useState<ParsedExpense | null>(found);

  const analyze = async () => {
    setBusy(true);
    setError(null);
    setWarning(null);
    setResult(null);
    try {
      const form = new FormData();
      form.set("text", text);
      const token = (await getSupabase()?.auth.getSession().catch(() => null))?.data.session?.access_token;
      const res = await fetch("/api/parse-expense", { method: "POST", headers: { ...langHeaders(), ...(token ? { Authorization: "Bearer " + token } : {}) }, body: form });
      const data = (await res.json()) as ParsedExpense & { error?: string; warning?: string };
      if (!res.ok) throw new Error(data.error || "تعذّر التحليل");
      setResult(data);
      if (data.warning) setWarning(data.warning);
    } catch (e) {
      // بديل فوري بدون خادم (مثلاً داخل تطبيق الجوال بدون اتصال)
      if (text.trim()) {
        setResult(parseExpenseText(text));
        setWarning("تم التحليل محلياً على الجهاز");
      } else {
        setError(e instanceof Error ? e.message : "تعذّر التحليل");
      }
    } finally {
      setBusy(false);
      void tellSpent();
    }
  };

  const use = () => {
    if (!result) return;
    const currency = result.currency || event.baseCurrency;
    onUse({
      title: result.title || result.vendor || "مصروف مستورد",
      vendor: result.vendor,
      categoryKey: result.categoryKey || "supplies",
      currency,
      exchangeRate: defaultRate(currency, event.baseCurrency),
      plannedAmount: result.amount ?? 0,
      actualAmount: result.amount,
      status: result.amount != null ? "paid" : "planned",
      dueDate: result.date,
      notes: `مستورد ${result.source === "ai" ? "بالذكاء الاصطناعي" : "بالمستخرج المحلي"}`,
    });
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <SectionTitle hint="تذكرة طيران، حجز فندق، فاتورة مطعم، أو رسالة البنك — نستخرج الجهة والتاريخ والعملة والمبلغ">لصق نص حجز أو رسالة</SectionTitle>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            placeholder={"مثال:\nشراء عبر نقاط البيع بمبلغ 245.50 SAR لدى STARBUCKS بتاريخ 2026-12-01"}
            className="w-full rounded-xl border border-sand-200 bg-sand-50 p-3 text-sm outline-none focus:border-teal-600 focus:bg-surface focus:ring-2 focus:ring-teal-100"
          />
        <Button className="mt-3 w-full" onClick={analyze} disabled={busy || !text.trim()}>
          {busy ? "جارٍ التحليل…" : "تحليل واستخراج"} <PointsCost kind="expense" />
        </Button>
        {error && <p className="mt-2 text-sm font-semibold text-over-600">{error}</p>}
      </Card>

      {result && (
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="font-bold">النتيجة</p>
            <div className="flex gap-1">
              <Badge tone={result.source === "ai" ? "teal" : "neutral"}>{result.source === "ai" ? "ذكاء اصطناعي" : "مستخرج محلي"}</Badge>
              <Badge tone={result.confidence === "high" ? "save" : result.confidence === "medium" ? "saffron" : "over"}>
                ثقة تقديرية {result.confidence === "high" ? "عالية" : result.confidence === "medium" ? "متوسطة" : "منخفضة"}
              </Badge>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <Info label="الجهة" value={result.vendor} />
            <Info label="التاريخ" value={result.date ? formatDate(result.date) : null} />
            <Info label="المبلغ" value={result.amount != null ? formatMoney(result.amount, result.currency || event.baseCurrency) : null} />
            <Info label="التصنيف" value={result.categoryKey ? `${CATEGORY_ICONS[result.categoryKey]} ${CATEGORY_LABELS[result.categoryKey]}` : null} />
          </dl>
          <p className="mt-2 text-sm">تحقق من المبلغ والعملة قبل الإضافة. {result.currency || "لم نتعرّف على العملة، راجع عملة الحدث."}</p>
          {warning && <p className="mt-3 text-xs text-ink-500">ℹ️ {warning}</p>}
          <Button variant="accent" className="mt-4 w-full" onClick={use}>
            مراجعة وإضافة كبند
          </Button>
        </Card>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-xl bg-sand-50 p-2.5">
      <dt className="text-xs text-ink-500">{label}</dt>
      <dd className={cx("font-semibold", !value && "text-ink-500")}>{value ?? "لم يُعثر عليه"}</dd>
    </div>
  );
}
