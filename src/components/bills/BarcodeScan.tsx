"use client";

import { useRef, useState } from "react";
import { cleanBarcode, readProductBarcodes } from "@/lib/barcode";
import { askText } from "@/lib/dialog";
import { Icon } from "../Icon";

/** زر صغير يصوّر باركود منتج بالكاميرا ويرجّع رقمه. لو المتصفح ما يقرأ الباركود يطلب كتابته */
export function BarcodeScan({ label, onCode, onMessage }: { label: string; onCode: (code: string) => void; onMessage: (m: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const manual = async (why: string) => {
    const typed = await askText(why, "", { ok: "تم" });
    const c = typed ? cleanBarcode(typed) : "";
    if (c) onCode(c);
  };
  const read = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const codes = await readProductBarcodes(file);
      if (codes === null) return manual("متصفحك ما يقرأ الباركود من الصور. اكتب الرقم المطبوع تحته:");
      if (!codes.length) return manual("ما قدرت أقرأ الباركود. صوّره قريب وواضح، أو اكتب الرقم المطبوع تحته:");
      onCode(codes[0]);
      onMessage("قُرئ الباركود " + codes[0]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className="press grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-sand-200 bg-surface text-teal-800 disabled:opacity-50" aria-label={label} title={label} disabled={busy} onClick={() => ref.current?.click()}>
        <Icon name="barcode" size={20} />
      </button>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          void read(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </>
  );
}
