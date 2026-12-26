import type { ReactNode } from "react";
import { Icon } from "../Icon";
import { cx } from "../ui";

/**
 * بطاقة الملخص وصف الأزرار فوقها: يستخدمهما «مصروف البيت» و«المصاريف المشتركة» معًا،
 * حتى تبقى الأحجام والمواضع نفسها عند التبديل بين القسمين.
 */
export function SummaryCard({ title, subtitle, before, after, label, value, negative, note, pct, tiles, footer }: {
  title: ReactNode;
  subtitle: ReactNode;
  /** زر على كل طرف (مبدّل الشهر) */
  before?: ReactNode;
  after?: ReactNode;
  label: ReactNode;
  value: ReactNode;
  negative?: boolean;
  note?: ReactNode;
  pct: number;
  tiles: { label: string; value: ReactNode; hint: string }[];
  footer?: ReactNode;
}) {
  return (
    <section className="hero-bg relative overflow-hidden rounded-[26px] px-5 pb-5 pt-4 text-white shadow-[0_18px_40px_-22px_rgb(var(--shade-rgb)/0.7)]">
      <svg aria-hidden viewBox="0 0 200 60" className="pointer-events-none absolute -bottom-2 left-0 h-16 w-full opacity-25" preserveAspectRatio="none">
        <path d="M0 40 C30 30 60 48 100 40 S170 30 200 38 V60 H0Z" fill="var(--color-sand-50)" />
      </svg>
      <div className={cx("relative flex items-center gap-2", before || after ? "justify-between" : "justify-center")}>
        {before}
        <div className="min-w-0 text-center">
          <p className="font-display text-2xl font-bold leading-tight">{title}</p>
          <p className="mt-0.5 text-xs text-white/70">{subtitle}</p>
        </div>
        {after}
      </div>
      <div className="relative mt-4 text-center">
        <p className="text-xs text-white/70">{label}</p>
        <p className={cx("num mt-0.5 font-display text-4xl font-bold", negative && "text-[#ffb3a3]")}>{value}</p>
        {note && <p className="mt-1 text-xs text-white/80">{note}</p>}
        <div className="mx-auto mt-3 h-1.5 max-w-xs overflow-hidden rounded-full bg-white/15">
          <div className="bar-fill h-full rounded-full bg-saffron-500" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <dl className="relative mt-4 grid grid-cols-3 gap-2 text-center">
        {tiles.map((x) => (
          <div key={x.label} className="rounded-2xl bg-white/[0.08] px-2 py-2.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]">
            <dt className="text-xs text-white/70">{x.label}</dt>
            <dd className="num mt-0.5 text-sm font-bold">{x.value}</dd>
            <dd className="text-2xs text-white/55">{x.hint}</dd>
          </div>
        ))}
      </dl>
      {footer && <p className="relative mt-3 text-center text-xs text-white/75">{footer}</p>}
    </section>
  );
}

export function ChipRow<T extends string>({ label, chips, value, onChange, addLabel, onAdd }: {
  label: string;
  chips: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  addLabel: string;
  onAdd: () => void;
}) {
  return (
    <div className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-0.5" role="tablist" aria-label={label}>
      {chips.map((c) => (
        <button
          key={c.key}
          role="tab"
          aria-selected={c.key === value}
          onClick={() => c.key !== value && onChange(c.key)}
          className={cx(
            "press shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold transition",
            c.key === value ? "bg-teal-900 text-white shadow-sm" : "bg-surface/70 text-ink-700 ring-1 ring-sand-200 hover:bg-surface",
          )}
        >
          {c.label}
        </button>
      ))}
      <button
        onClick={onAdd}
        className="press inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-teal-800 border border-dashed border-teal-600/40 hover:bg-teal-50"
      >
        <Icon name="plus" size={14} />
        {addLabel}
      </button>
    </div>
  );
}
