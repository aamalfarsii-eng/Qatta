"use client";

import { useEffect, useState } from "react";
import { getLang, LANGS, setLang, type Lang } from "@/lib/i18n";
import { cx } from "./ui";

/** اختيار اللغة: كل لغة مكتوبة باسمها، ولا تُترجم */
export function LangSwitch({ className }: { className?: string }) {
  const [lang, set] = useState<Lang>("ar");
  useEffect(() => set(getLang()), []);
  return (
    <div translate="no" role="radiogroup" aria-label="Language / اللغة" className={cx("inline-flex rounded-full bg-sand-100 p-1", className)}>
      {LANGS.map((l) => (
        <button
          key={l.id}
          type="button"
          role="radio"
          aria-checked={lang === l.id}
          lang={l.id}
          onClick={() => l.id !== lang && setLang(l.id)}
          className={cx("press min-h-9 rounded-full px-3 text-sm font-semibold", lang === l.id ? "bg-surface text-teal-800 shadow-sm" : "text-ink-500")}
        >
          {l.name}
        </button>
      ))}
    </div>
  );
}
