"use client";

import { currencySymbol } from "@/lib/format";
import { padPress } from "@/lib/quickAdd";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0"];

/** المبلغ ولوحة أرقامه. الحقل يقبل كيبورد الكمبيوتر، وعلى الجوال لوحتنا بدل كيبورد النظام حتى لا يغطي الورقة */
export function QuickPad({ value, currency, onChange, onEnter }: { value: string; currency: string; onChange: (v: string) => void; onEnter?: () => void }) {
  return (
    <div>
      <label className="block text-center">
        <span className="text-xs text-ink-500">المبلغ، <span translate="no">{currencySymbol(currency)}</span></span>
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
      </label>
      <div className="pad mt-2" translate="no">
        {KEYS.map((k) => <button key={k} type="button" className="press" onClick={() => onChange(padPress(value, k))}>{k}</button>)}
        <button type="button" className="press grid place-items-center" aria-label="امسح آخر رقم" onClick={() => onChange(value.slice(0, -1))}><svg aria-hidden viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5.5h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9L3 12Z" /><path d="m11.5 9.5 5 5M16.5 9.5l-5 5" /></svg></button>
      </div>
    </div>
  );
}
