"use client";

import { Icon, type IconName } from "./Icon";
import { cx } from "./ui";

/**
 * قائمة أقسام داخل الصفحة بنفس زجاج الشريط السفلي: ضوء ينزل من الحافة العليا
 * على القسم الفعّال وينزلق معه. الخانات متساوية، فالموضع نسبة مئوية ويعمل بالاتجاهين.
 */
export function GlassTabs<T extends string>({ label, tabs, value, onChange, className }: {
  label: string;
  tabs: readonly { key: T; label: string; icon?: IconName }[];
  value: T;
  onChange: (key: T) => void;
  className?: string;
}) {
  const at = tabs.findIndex((t) => t.key === value);
  return (
    <nav aria-label={label} className={cx("glass-tabs", className)}>
      {at >= 0 && (
        <span aria-hidden className="glass-tabs-beam" style={{ width: `${100 / tabs.length}%`, insetInlineStart: `${(at * 100) / tabs.length}%` }} />
      )}
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          aria-current={t.key === value ? "true" : undefined}
          onClick={() => onChange(t.key)}
          className="glass-tab flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 py-2.5 text-sm font-semibold leading-tight"
        >
          {t.icon && <Icon name={t.icon} size={18} />}
          <span className="max-w-full text-center">{t.label}</span>
        </button>
      ))}
    </nav>
  );
}
