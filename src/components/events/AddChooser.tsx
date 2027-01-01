"use client";

// ورقة الإضافة تحت زر +: لوحة أرقام للمبلغ، لصق رسالة البنك، ومسح الفاتورة،
// ومعها رفع ملف، ومن فواتيري المحفوظة، والدخل للمشروع القائم.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { clipboardText, padAmount } from "@/lib/quickAdd";
import { Icon, type IconName } from "../Icon";
import { Button, Sheet } from "../ui";
import { t } from "@/lib/i18n";
import { QuickPad } from "./QuickPad";

export function AddChooser({
  open,
  onClose,
  title,
  currency,
  onNew,
  newLabel,
  onIncome,
  onManual,
  onMore,
  onFiles,
  onBills,
  onPaste,
  destinations,
  destination,
  onDestination,
  extras,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  currency: string;
  /** من الصفحة الرئيسية: إنشاء حدث أو مشروع جديد بدل الإضافة */
  onNew?: () => void;
  newLabel?: string;
  /** المشروع القائم: تسجيل دخل */
  onIncome?: (amount: number | null, title: string) => void;
  onManual: (amount: number | null, title: string) => void;
  /** تفاصيل أكثر: مخطط، مسترجع، دافع آخر، تقسيم */
  onMore?: (amount: number | null, title: string) => void;
  onFiles: (files: File[]) => void;
  onBills: () => void;
  /** النص من الحافظة إن سمح الجهاز بقراءتها */
  onPaste: (text: string) => void;
  /** وين ينضاف المصروف: يظهر قبل الحفظ ويقدر يغيّره */
  /** group: عنوان مجموعة في القائمة (مثل «في هذه الصفحة»)؛ المجموعات تظهر بترتيب أول ظهور */
  destinations?: { id: string; label: string; kind: string; group?: string }[];
  destination?: string;
  onDestination?: (id: string) => void;
  /** اختصارات إضافية تحت الزر، مثل «مبلغ مسترجع» و«تسجيل تسوية» في الرحلة */
  extras?: { key: string; label: string; icon: IconName; run: (amount: number | null, title: string) => void }[];
}) {
  const camera = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [what, setWhat] = useState("");
  useEffect(() => { if (open) { setValue(""); setWhat(""); } }, [open]);
  const amount = padAmount(value);
  const ways: { key: string; icon: IconName; label: string; run: () => void }[] = [
    { key: "paste", icon: "clipboard", label: "لصق رسالة بنك", run: () => void clipboardText().then(onPaste) },
    { key: "camera", icon: "camera", label: "مسح الفاتورة", run: () => camera.current?.click() },
    { key: "file", icon: "upload", label: "صورة أو PDF", run: () => file.current?.click() },
  ];
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="space-y-3">
        {destinations && destinations.length > 0 && onDestination && (
          <label className="add-dest">
            <Icon name="pin" size={16} />
            <span className="shrink-0 text-xs font-semibold text-ink-700">ينضاف إلى</span>
            {destinations.length === 1 ? (
              <b className="min-w-0 flex-1 truncate text-sm text-ink-900" translate="no">{destinations[0].label}</b>
            ) : (
              <select aria-label="وجهة المصروف" value={destination} onChange={(e) => onDestination(e.target.value)} className="min-w-0 flex-1 truncate bg-transparent text-sm font-bold text-ink-900">
                {destinations.some((d) => d.group)
                  ? [...new Set(destinations.map((d) => d.group ?? ""))].map((g) => (
                      <optgroup key={g} label={t(g)}>
                        {destinations.filter((d) => (d.group ?? "") === g).map((d) => <option key={d.id} value={d.id}>{d.label} · {t(d.kind)}</option>)}
                      </optgroup>
                    ))
                  : destinations.map((d) => <option key={d.id} value={d.id}>{d.label} · {t(d.kind)}</option>)}
              </select>
            )}
          </label>
        )}
        <div className="grid grid-cols-3 gap-2">
          {ways.map((w) => (
            <button key={w.key} type="button" onClick={w.run} className={`quick-way press is-${w.key}`}>
              <Icon name={w.icon} size={16} />
              {w.label}
            </button>
          ))}
        </div>
        <QuickPad value={value} currency={currency} onChange={setValue} onEnter={() => onManual(amount, what.trim())}>
          <label className="quick-field">
            <input aria-label="الوصف" placeholder="الوصف أو المتجر" autoComplete="off" enterKeyHint="next" value={what} maxLength={120} onChange={(e) => setWhat(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onManual(amount, what.trim()); } }} />
          </label>
        </QuickPad>
        {onIncome ? (
          // نفس زرّي إضافة مصروف البيت: أحمر للمصروف وأخضر للدخل
          <div className="add-pair">
            <button type="button" className="press is-spend" onClick={() => onManual(amount, what.trim())}>− مصروف</button>
            <button type="button" className="press is-income" onClick={() => onIncome(amount, what.trim())}>+ دخل</button>
          </div>
        ) : (
          <div className="add-pair is-one">
            <button type="button" className="press is-spend" onClick={() => onManual(amount, what.trim())}>− مصروف</button>
          </div>
        )}
        {extras && extras.length > 0 && (
          <div className="add-extras">
            {extras.map((x) => (
              <button key={x.key} type="button" onClick={() => x.run(amount, what.trim())} className={`press is-${x.key}`}>
                <Icon name={x.icon} size={16} /> {t(x.label)}
              </button>
            ))}
          </div>
        )}
        {onMore && <button type="button" onClick={() => onMore(amount, what.trim())} className="press mx-auto flex min-h-10 items-center px-3 text-sm font-semibold text-ink-700">{t("تفاصيل أكثر: مخطط، مسترجع، دافع ثاني")}</button>}
        <div className="flex items-center justify-center gap-2 text-sm font-semibold text-teal-800">
          <button type="button" onClick={onBills} className="press flex min-h-11 items-center gap-1.5 px-3"><Icon name="receipt" size={17} /> من فواتيري</button>
          {onNew && <button type="button" onClick={onNew} className="press flex min-h-11 items-center gap-1.5 px-3"><Icon name="plus" size={16} /> {newLabel}</button>}
        </div>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" aria-label="كاميرا" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFiles([f]); }} />
      <input ref={file} type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" aria-label="ملف الفاتورة" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) onFiles(fs); }} />
    </Sheet>
  );
}
