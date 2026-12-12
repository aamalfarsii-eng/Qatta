"use client";

import { useEffect, useState } from "react";
import { DEFAULT_THEME, THEMES, applyTheme, currentTheme, type ThemeId } from "@/lib/theme";
import { cx } from "../ui";

/** منتقي المظهر: كل بطاقة تعرض نفسها بألوان ثيمها (data-theme على البطاقة) */
export function ThemePicker() {
  const [active, setActive] = useState<ThemeId>(DEFAULT_THEME);
  useEffect(() => setActive(currentTheme()), []);

  return (
    <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="المظهر">
      {THEMES.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            data-theme={t.id}
            role="radio"
            aria-checked={on}
            onClick={(e) => {
              setActive(t.id);
              applyTheme(t.id, { x: e.clientX, y: e.clientY });
            }}
            className={cx(
              "press glass overflow-hidden rounded-[22px] !bg-surface p-1.5 text-right",
              on && "outline outline-2 outline-offset-2 outline-[var(--color-saffron-500)]",
            )}
          >
            <div className="hero-bg relative h-24 overflow-hidden rounded-[17px] px-3 pt-3 text-white">
              <div aria-hidden className="blob pointer-events-none absolute -bottom-10 -left-8 h-24 w-24 rounded-full opacity-40 blur-2xl" />
              <p className="relative font-display text-xl font-bold leading-none">حسبة</p>
              <div className="relative mt-2 h-1.5 w-16 overflow-hidden rounded-full bg-white/15">
                <div className="h-full w-2/3 rounded-full bg-[var(--color-saffron-500)]" />
              </div>
              <div aria-hidden className="sadu absolute inset-x-2 bottom-2.5" />
              <span aria-hidden className="fab-core absolute left-2.5 top-2.5 grid h-8 w-8 place-items-center rounded-full text-lg leading-none">
                +
              </span>
            </div>
            <div className="flex items-start justify-between gap-2 px-1.5 pb-1.5 pt-2.5">
              <div className="min-w-0">
                <p className="font-bold text-ink-900">{t.name}</p>
                <p className="text-[11px] leading-snug text-ink-500">{t.mood}</p>
              </div>
              <span
                aria-hidden
                className={cx(
                  "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold transition",
                  on ? "btn-primary" : "border border-sand-300 text-transparent",
                )}
              >
                ✓
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
