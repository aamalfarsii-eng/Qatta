"use client";

import { useEffect, useState } from "react";
import { AUTO_THEME, DEFAULT_THEME, THEMES, applyAutoTheme, applyTheme, storedTheme, themeAttrs, type ThemeId } from "@/lib/theme";
import { cx } from "../ui";

/** منتقي المظهر: كل بطاقة تعرض نفسها بألوان ثيمها (data-theme على البطاقة) */
export function ThemePicker() {
  const [active, setActive] = useState<ThemeId | typeof AUTO_THEME>(DEFAULT_THEME);
  useEffect(() => setActive(storedTheme()), []);
  const auto = active === AUTO_THEME;

  return (
    <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="المظهر">
      <button
        role="radio"
        aria-checked={auto}
        onClick={(e) => {
          setActive(AUTO_THEME);
          applyAutoTheme({ x: e.clientX, y: e.clientY });
        }}
        className={cx(
          "press glass col-span-2 flex min-h-14 items-center justify-between gap-3 rounded-[22px] !bg-surface px-4 py-3 text-start",
          auto && "outline outline-2 outline-offset-2 outline-[var(--color-saffron-500)]",
        )}
      >
        <span className="min-w-0">
          <span className="block font-bold text-ink-900">تلقائي حسب الجهاز</span>
          <span className="block text-xs text-ink-500">ليل في الوضع الداكن، وصبح في الفاتح</span>
        </span>
        <span aria-hidden className={cx("grid h-5 w-5 shrink-0 place-items-center rounded-full text-2xs font-bold", auto ? "btn-primary" : "border border-sand-300 text-transparent")}>✓</span>
      </button>
      {THEMES.map((t, i) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            {...themeAttrs(t.id)}
            role="radio"
            aria-checked={on}
            onClick={(e) => {
              setActive(t.id);
              applyTheme(t.id, { x: e.clientX, y: e.clientY });
            }}
            className={cx(
              "press glass overflow-hidden rounded-[22px] !bg-surface p-1.5 text-start",
              // البطاقة الأخيرة وحدها في صفها تأخذ العرض كله
              i === THEMES.length - 1 && THEMES.length % 2 === 1 && "col-span-2",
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
              <span aria-hidden className="fab-core absolute end-2.5 top-2.5 grid h-8 w-8 place-items-center rounded-full text-lg leading-none">
                +
              </span>
            </div>
            <div className="flex items-start justify-between gap-2 px-1.5 pb-1.5 pt-2.5">
              <div className="min-w-0">
                <p className="font-bold text-ink-900">{t.name}</p>
                <p className="text-xs leading-snug text-ink-500">{t.mood}</p>
              </div>
              <span
                aria-hidden
                className={cx(
                  "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-2xs font-bold transition",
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
