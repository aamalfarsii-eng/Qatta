"use client";

import { useEffect, useRef, useState } from "react";
import type { BudgetEvent, CategoryKey } from "@/types/budget";
import { formatMoney } from "@/lib/format";
import { compressImage } from "@/lib/media";
import { linesSum, totalGap, type ParsedReceipt } from "@/lib/receipt";
import { getSupabase } from "@/lib/supabase";
import { AmountInput, Button, Card, SectionTitle, Select, TextInput, cx } from "../ui";
import { IconChip } from "../Icon";

export interface ReceiptRow {
  title: string;
  amount: number;
  categoryKey: CategoryKey;
}

/** صورة أو أكثر لنفس الفاتورة، تطلع أسطرها بنود تراجعها قبل الحفظ */
export function ReceiptImport({
  event,
  categories,
  onAdd,
}: {
  event: BudgetEvent;
  categories: { key: CategoryKey; label: string }[];
  onAdd: (rows: ReceiptRow[], meta: { vendor: string | null; date: string | null; currency: string }) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ParsedReceipt | null>(null);
  const [rows, setRows] = useState<(ReceiptRow & { on: boolean })[]>([]);
  const [vendor, setVendor] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("/api/parse-receipt")
      .then((r) => r.json())
      .then((d: { enabled?: boolean }) => setEnabled(!!d.enabled))
      .catch(() => setEnabled(null));
  }, []);
  const fallback = categories[0]?.key ?? "supplies";
  const pickCat = (k: string | null): CategoryKey => (k && categories.some((c) => c.key === k) ? (k as CategoryKey) : fallback);

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    setFiles((f) => [...f, ...Array.from(list)].slice(0, 5));
    setResult(null);
    setError(null);
  };

  const analyze = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const form = new FormData();
      for (const f of files) {
        if (f.type.startsWith("image/")) {
          const { blob } = await compressImage(f, 2000, 0.85);
          form.append("files", new File([blob], "receipt.jpg", { type: "image/jpeg" }));
        } else form.append("files", f);
      }
      const token = (await getSupabase()?.auth.getSession())?.data.session?.access_token;
      const res = await fetch("/api/parse-receipt", { method: "POST", body: form, headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const data = (await res.json().catch(() => ({}))) as ParsedReceipt & { error?: string };
      if (!res.ok) throw new Error(data.error || "تعذّر قراءة الفاتورة");
      setResult(data);
      setVendor(data.vendor ?? "");
      setRows(data.lines.map((l) => ({ title: l.title, amount: l.amount, categoryKey: pickCat(l.categoryKey), on: true })));
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر قراءة الفاتورة");
    } finally {
      setBusy(false);
    }
  };

  const currency = result?.currency || event.baseCurrency;
  const chosen = rows.filter((r) => r.on && r.amount > 0 && r.title.trim());
  const sum = linesSum(chosen);
  const gap = result ? totalGap(rows, result.total) : null;
  const patch = (i: number, p: Partial<ReceiptRow & { on: boolean }>) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const save = (asOne: boolean) => {
    const meta = { vendor: vendor.trim() || null, date: result?.date ?? null, currency };
    if (asOne) onAdd([{ title: vendor.trim() || "فاتورة", amount: result?.total ?? sum, categoryKey: chosen[0]?.categoryKey ?? fallback }], meta);
    else onAdd(chosen.map(({ title, amount, categoryKey }) => ({ title: title.trim(), amount, categoryKey })), meta);
    setFiles([]);
    setResult(null);
    setRows([]);
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <SectionTitle hint="صوّر الفاتورة، ولو طويلة صوّرها على أكثر من صورة. تطلع لك الأسطر بنود تراجعها قبل الحفظ">فاتورة فيها أكثر من بند</SectionTitle>
        <button
          onClick={() => fileRef.current?.click()}
          className={cx(
            "flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-sm transition",
            files.length ? "border-teal-600 bg-teal-50 text-teal-900" : "border-sand-300 text-ink-500 hover:border-teal-600",
          )}
        >
          <IconChip name="receipt" size={24} className="!size-14" />
          <span className="mt-2">{files.length ? `${files.length} ${files.length === 1 ? "صورة" : "صور"}، اضغط تضيف ثانية` : "صوّر الفاتورة أو اختر صورها"}</span>
          <span className="text-xs text-ink-500">لحد 5 صور، أو ملف PDF</span>
        </button>
        <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
        {files.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {files.map((f, i) => (
              <button key={i} onClick={() => setFiles((l) => l.filter((_, j) => j !== i))} className="rounded-full bg-sand-100 px-2.5 py-1 text-2xs text-ink-700 hover:bg-over-50" aria-label={`شيل ${f.name}`}>
                {f.type === "application/pdf" ? "📄" : "🖼"} {i + 1} ✕
              </button>
            ))}
          </div>
        )}
        {enabled === false && <p className="mt-2 rounded-xl bg-sand-100 px-3 py-2 text-xs text-ink-700">قراءة الصور تحتاج تفعيل الذكاء الاصطناعي في إعدادات الموقع. لين ذاك الوقت تقدر تلصق نص الفاتورة تحت.</p>}
        <Button className="mt-3 w-full" onClick={analyze} disabled={busy || !files.length || enabled === false}>
          {busy ? "أقرأ الفاتورة…" : "اقرأ الأسطر"}
        </Button>
        {error && <p role="alert" className="mt-2 text-sm text-over-600">{error}</p>}
      </Card>

      {result && (
        <Card className="p-4">
          <div className="grid grid-cols-2 gap-2">
            <TextInput value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="الجهة" aria-label="الجهة" />
            <p className="self-center text-xs text-ink-500">{result.date ?? "بدون تاريخ"} · {currency}</p>
          </div>
          <ul className="mt-3 divide-y divide-sand-100">
            {rows.map((r, i) => (
              <li key={i} className={cx("grid grid-cols-[auto_1fr_6.5rem] items-center gap-2 py-2", !r.on && "opacity-45")}>
                <input type="checkbox" checked={r.on} onChange={(e) => patch(i, { on: e.target.checked })} className="accent-teal-700" aria-label={`ضمّن ${r.title}`} />
                <div className="min-w-0 space-y-1">
                  <TextInput value={r.title} onChange={(e) => patch(i, { title: e.target.value })} className="h-9" aria-label="اسم البند" />
                  {categories.length > 1 && (
                    <Select value={r.categoryKey} onChange={(e) => patch(i, { categoryKey: e.target.value as CategoryKey })} className="h-8 text-xs" aria-label="التصنيف">
                      {categories.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
                <AmountInput value={r.amount} onCommit={(v) => patch(i, { amount: v ?? 0 })} ariaLabel="المبلغ" className="h-9 tabular-nums" />
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-baseline justify-between text-sm">
            <span className="text-ink-500">المختار {chosen.length} من {rows.length}</span>
            <span className="tabular-nums">{formatMoney(sum, currency)}</span>
          </div>
          {gap != null && gap !== 0 && (
            <p className="mt-1 text-xs text-ink-500">
              مجموع الفاتورة {formatMoney(result.total ?? 0, currency)}، والفرق <span className={gap > 0 ? "text-over-600" : "text-save-600"}>{formatMoney(Math.abs(gap), currency)}</span>. راجع الأسطر أو أضف سطر للفرق.
            </p>
          )}
          {result.confidence === "low" && <p className="mt-1 text-xs text-over-600">الصورة مو واضحة مرة، راجع المبالغ زين.</p>}
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <Button onClick={() => save(false)} disabled={!chosen.length}>
              أضف {chosen.length} {chosen.length === 1 ? "بند" : "بنود"}
            </Button>
            <Button variant="secondary" onClick={() => save(true)} disabled={!chosen.length}>
              أضفها بند واحد بالإجمالي
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
