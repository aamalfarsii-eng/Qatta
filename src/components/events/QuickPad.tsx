"use client";

import type { ReactNode } from "react";
import { currencySymbol } from "@/lib/format";
import { padPress } from "@/lib/quickAdd";

const ROWS = [["1", "2", "3", "back"], ["4", "5", "6", "."], ["7", "8", "9", "0"]];

/** المبلغ ولوحة أرقامه. الحقل يقبل كيبورد الكمبيوتر، وعلى الجوال لوحتنا بدل كيبورد النظام حتى لا يغطي الورقة */
export function QuickPad({ value, currency, onChange, onEnter, children }: { value: string; currency: string; onChange: (v: string) => void; onEnter?: () => void; /** ما بين المبلغ واللوحة */ children?: ReactNode }) {
  return (
    <div className="space-y-2">
      <label className="quick-field is-amount">
        <span className="shrink-0 text-sm text-ink-500">المبلغ</span>
        <input
          className="quick-amount"
          inputMode="none"
          autoComplete="off"
          aria-label="المبلغ"
          placeholder="0"
          value={value}
          onChange={(e) => onChange(padPress("", e.target.value))}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onEnter?.(); } }}
        />
        <span className="shrink-0 text-sm font-semibold text-teal-700" translate="no">{currencySymbol(currency)}</span>
      </label>
      {children}
      <div className="pad" translate="no">
        {ROWS.flat().map((k) => k === "back" ? (
          <button key={k} type="button" className="press grid place-items-center is-back" aria-label="امسح آخر رقم" onClick={() => onChange(value.slice(0, -1))}><svg aria-hidden viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5.5h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9L3 12Z" /><path d="m11.5 9.5 5 5M16.5 9.5l-5 5" /></svg></button>
        ) : (
          <button key={k} type="button" className="press" onClick={() => onChange(padPress(value, k))}>{k}</button>
        ))}
      </div>
    </div>
  );
}
