"use client";

import { Icon, type IconName } from "./Icon";
import { cx } from "./ui";

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  active?: boolean;
  onClick: () => void;
}

/**
 * الشريط السفلي العائم: القائمة على الجنبين وزر الإضافة بالنص.
 * الصفحات تحجز تحته مسافة (pb-nav) عشان ما يغطي آخر بطاقة.
 */
export function NavBar({ items, add }: { items: NavItem[]; add?: { label: string; onClick: () => void } | null }) {
  const half = Math.ceil(items.length / 2);
  const start = add ? items.slice(0, half) : items;
  const end = add ? items.slice(half) : [];
  return (
    <div className="nav-float pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3">
      <nav aria-label="القائمة" className="nav-pill pointer-events-auto flex w-full max-w-md items-stretch rounded-[30px] px-1.5">
        {start.map((it) => (
          <NavButton key={it.key} item={it} />
        ))}
        {add && (
          <div className="flex shrink-0 items-center justify-center px-1.5">
            <button onClick={add.onClick} aria-label={add.label} title={add.label} className="press nav-add grid h-[52px] w-[52px] place-items-center rounded-full">
              <Icon name="plus" size={26} />
            </button>
          </div>
        )}
        {end.map((it) => (
          <NavButton key={it.key} item={it} />
        ))}
      </nav>
    </div>
  );
}

function NavButton({ item }: { item: NavItem }) {
  return (
    <button
      onClick={item.onClick}
      aria-current={item.active ? "page" : undefined}
      className={cx("press nav-item flex min-w-0 flex-1 flex-col items-center justify-center gap-1 py-2.5", item.active && "is-on")}
    >
      <Icon name={item.icon} size={22} />
      <span className="w-full truncate text-center text-[11px] font-semibold leading-tight">{item.label}</span>
    </button>
  );
}
