"use client";

// ورقة الإضافة تحت زر +: لوحة أرقام للمبلغ، لصق رسالة البنك، ومسح الفاتورة،
// ومعها رفع ملف، ومن فواتيري المحفوظة، والدخل للمشروع القائم.

import { useEffect, useRef, useState } from "react";
import { clipboardText, padAmount } from "@/lib/quickAdd";
import { Icon, type IconName } from "../Icon";
import { Button, Sheet } from "../ui";
import { QuickPad } from "./QuickPad";

export function AddChooser({
  open,
  onClose,
  title,
  currency,
  into,
  onNew,
  newLabel,
  onIncome,
  onManual,
  onFiles,
  onBills,
  onPaste,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  currency: string;
  /** من الصفحة الرئيسية: اسم الحدث الذي تُضاف فيه */
  into?: string;
  /** من الصفحة الرئيسية: إنشاء حدث أو مشروع جديد بدل الإضافة */
  onNew?: () => void;
  newLabel?: string;
  /** المشروع القائم: تسجيل دخل */
  onIncome?: (amount: number | null) => void;
  onManual: (amount: number | null) => void;
  onFiles: (files: File[]) => void;
  onBills: () => void;
  /** النص من الحافظة إن سمح الجهاز بقراءتها */
  onPaste: (text: string) => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  useEffect(() => { if (open) setValue(""); }, [open]);
  const amount = padAmount(value);
  const ways: { key: string; icon: IconName; label: string; run: () => void }[] = [
    { key: "paste", icon: "clipboard", label: "لصق رسالة بنك", run: () => void clipboardText().then(onPaste) },
    { key: "camera", icon: "camera", label: "مسح الفاتورة", run: () => camera.current?.click() },
    { key: "file", icon: "upload", label: "صورة أو PDF", run: () => file.current?.click() },
  ];
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="space-y-3">
        {onNew && (
          <button type="button" onClick={onNew} className="press flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-sand-300 text-sm font-semibold text-ink-900">
            <Icon name="plus" size={17} /> {newLabel}
          </button>
        )}
        {into && <p className="truncate text-center text-sm text-ink-700">مصروف في <b translate="no">{into}</b></p>}
        <div className="grid grid-cols-3 gap-2">
          {ways.map((w) => (
            <button key={w.key} type="button" onClick={w.run} className="quick-way press">
              <Icon name={w.icon} size={22} />
              {w.label}
            </button>
          ))}
        </div>
        <QuickPad value={value} currency={currency} onChange={setValue} onEnter={() => onManual(amount)} />
        <div className="flex gap-2">
          {onIncome && <Button size="lg" variant="secondary" className="flex-1" onClick={() => onIncome(amount)}>دخل</Button>}
          <Button size="lg" className="flex-[2]" onClick={() => onManual(amount)}>{onIncome ? "مصروف" : amount ? "متابعة" : "إدخال يدوي"}</Button>
        </div>
        <button type="button" onClick={onBills} className="press flex min-h-11 w-full items-center justify-center gap-2 text-sm font-semibold text-teal-800">
          <Icon name="receipt" size={17} /> من فواتيري
        </button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" aria-label="كاميرا" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFiles([f]); }} />
      <input ref={file} type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" aria-label="ملف الفاتورة" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) onFiles(fs); }} />
    </Sheet>
  );
}
