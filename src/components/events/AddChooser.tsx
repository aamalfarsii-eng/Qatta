"use client";

// كل طرق الإضافة في مكان واحد تحت زر +، بدل تبويب «استيراد» منفصل:
// يدوي، تصوير فاتورة، رفع صورة أو PDF، من فواتيري المحفوظة، لصق رسالة بنك أو حجز.

import { useRef } from "react";
import { IconChip, type IconName } from "../Icon";
import { Sheet } from "../ui";

export function AddChooser({
  open,
  onClose,
  title,
  onIncome,
  onManual,
  onFiles,
  onBills,
  onPaste,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** المشروع القائم: تسجيل دخل */
  onIncome?: () => void;
  onManual: () => void;
  onFiles: (files: File[]) => void;
  onBills: () => void;
  onPaste: () => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const rows: { key: string; icon: IconName; label: string; hint: string; run: () => void; main?: boolean }[] = [
    ...(onIncome ? [{ key: "income", icon: "coins" as const, label: "دخل", hint: "إيجار أو مبيعات أو دفعة عميل", run: onIncome, main: true }] : []),
    { key: "manual", icon: "pen", label: onIncome ? "مصروف" : "إدخال يدوي", hint: "اسم المصروف ومبلغه، والتصنيف يُقترح لحاله", run: onManual, main: true },
    { key: "camera", icon: "camera", label: "تصوير فاتورة", hint: "نقرأ الأصناف والأسعار من الصورة", run: () => camera.current?.click() },
    { key: "file", icon: "upload", label: "رفع صورة أو PDF", hint: "فاتورة أو أكثر من جهازك", run: () => file.current?.click() },
    { key: "bills", icon: "receipt", label: "من فواتيري", hint: "فاتورة محفوظة سابقًا، تنسخها هنا", run: onBills },
    { key: "paste", icon: "clipboard", label: "لصق رسالة", hint: "رسالة بنك أو تأكيد حجز", run: onPaste },
  ];
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="stagger space-y-2">
        {rows.map((r) => (
          <button
            key={r.key}
            type="button"
            onClick={r.run}
            className={
              "press flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-start " +
              (r.main ? "bg-teal-50 shadow-[inset_0_0_0_1.5px_var(--color-teal-600)]" : "bg-sand-50 hover:bg-sand-100")
            }
          >
            <IconChip name={r.icon} size={20} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink-900">{r.label}</span>
              <span className="block truncate text-xs text-ink-500">{r.hint}</span>
            </span>
          </button>
        ))}
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" aria-label="كاميرا" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFiles([f]); }} />
      <input ref={file} type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" aria-label="ملف الفاتورة" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) onFiles(fs); }} />
    </Sheet>
  );
}
