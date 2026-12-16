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

type Mode = "text" | "file";

export function SmartImport({ event, onUse }: { event: BudgetEvent; onUse: (draft: ItemDraft) => void }) {
  const [mode, setMode] = useState<Mode>("text");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [result, setResult] = useState<ParsedExpense | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const analyze = async () => {
    setBusy(true);
    setError(null);
    setWarning(null);
    setResult(null);
    try {
      const form = new FormData();
      if (mode === "text") form.set("text", text);
      if (mode === "file" && file) form.set("file", file);
      const res = await fetch("/api/parse-expense", { method: "POST", body: form });
      const data = (await res.json()) as ParsedExpense & { error?: string; warning?: string };
      if (!res.ok) throw new Error(data.error || "تعذّر التحليل");
      setResult(data);
      if (data.warning) setWarning(data.warning);
    } catch (e) {
      // بديل فوري بدون خادم (مثلاً داخل تطبيق الجوال بدون اتصال)
      if (mode === "text" && text.trim()) {
        setResult(parseExpenseText(text));
        setWarning("تم التحليل محلياً على الجهاز");
      } else {
        setError(e instanceof Error ? e.message : "تعذّر التحليل");
      }
    } finally {
      setBusy(false);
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
        <SectionTitle hint="تذكرة طيران، حجز فندق، فاتورة مطعم، أو رسالة البنك — نستخرج الجهة والتاريخ والعملة والمبلغ">الاستيراد الذكي</SectionTitle>
        <Segmented
          value={mode}
          onChange={(m) => {
            setMode(m);
            setResult(null);
            setError(null);
          }}
          options={[
            { value: "text", label: "لصق نص" },
            { value: "file", label: "رفع PDF أو صورة" },
          ]}
          className="mb-3"
        />
        {mode === "text" ? (
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            placeholder={"مثال:\nشراء عبر نقاط البيع بمبلغ 245.50 SAR لدى STARBUCKS بتاريخ 2026-12-01"}
            className="w-full rounded-xl border border-sand-200 bg-sand-50 p-3 text-sm outline-none focus:border-teal-600 focus:bg-surface focus:ring-2 focus:ring-teal-100"
          />
        ) : (
          <button
            onClick={() => fileRef.current?.click()}
            className={cx(
              "flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-sm transition",
              file ? "border-teal-600 bg-teal-50 text-teal-900" : "border-sand-300 text-ink-500 hover:border-teal-600",
            )}
          >
            <IconChip name={file ? "file" : "upload"} size={24} className="!size-14" />
            <span className="mt-2 font-semibold">{file ? file.name : "اختر ملف PDF أو صورة فاتورة"}</span>
            <span className="text-xs">PDF، JPG، PNG، WEBP — حتى 10 ميجابايت</span>
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp,image/gif"
          capture="environment"
          className="hidden"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <Button className="mt-3 w-full" onClick={analyze} disabled={busy || (mode === "text" ? !text.trim() : !file)}>
          {busy ? "جارٍ التحليل…" : "تحليل واستخراج"}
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
