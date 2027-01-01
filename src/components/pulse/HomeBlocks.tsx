"use client";
// الرئيسية: إجراءات سريعة، وحساباتك النشطة. أرقام من ملخص الأحداث الموجود فقط، بلا طلبات إضافية.
import { formatMoney } from "@/lib/format";
import { activeAccounts } from "@/lib/pulse";
import type { EventSummary } from "@/types/budget";
import { Icon, IconChip, type IconName } from "../Icon";
import { BigMoney, Chevron } from "../Scene";
import { t } from "@/lib/i18n";

export type QuickAction = "spend" | "bill" | "event" | "project";
const QUICK: { key: QuickAction; label: string; icon: IconName }[] = [
  { key: "spend", label: "إضافة مصروف", icon: "plus" },
  { key: "bill", label: "تصوير فاتورة", icon: "camera" },
  { key: "event", label: "رحلة أو مناسبة", icon: "calendar" },
  { key: "project", label: "مشروع جديد", icon: "crane" },
];

export function QuickActions({ onPick }: { onPick: (a: QuickAction) => void }) {
  return (
    <nav aria-label="إجراءات سريعة" className="home-quick">
      {QUICK.map((q) => (
        <button key={q.key} type="button" onClick={() => onPick(q.key)} className="home-quick-btn press" data-main={q.key === "spend" || undefined}>
          <Icon name={q.icon} size={20} />
          <span>{q.label}</span>
        </button>
      ))}
    </nav>
  );
}

const TYPE_ICON: Partial<Record<EventSummary["type"], IconName>> = { project: "crane" };

export function ActiveAccounts({ events, today, onOpen, onAll }: { events: EventSummary[]; today: string; onOpen: (id: string) => void; onAll?: () => void }) {
  const list = activeAccounts(events, today);
  if (!list.length) return null;
  return (
    <section aria-label="حساباتك النشطة" className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-lg font-bold text-ink-900">حساباتك النشطة</h2>
        {onAll && <button type="button" onClick={onAll} className="home-link press">{t("الكل")} <Chevron to="end" size={14} /></button>}
      </div>
      <ul className="home-accounts">
        {list.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => onOpen(a.id)} className="home-account press" data-over={a.label === "متجاوز" || undefined}>
              <span className="flex min-w-0 items-center gap-2">
                <IconChip name={TYPE_ICON[a.type] ?? "calendar"} size={16} className="sm" />
                <b className="min-w-0 flex-1 truncate text-ink-900" translate="no">{a.name}</b>
                <Chevron to="end" size={15} />
              </span>
              <span className="home-account-num">
                <small>{t(a.label)}</small>
                <b className="num"><BigMoney text={formatMoney(a.value, a.currency)} /></b>
              </span>
              {a.pct != null && (
                <span className="home-account-bar" aria-label={`${a.pct}٪ ${t(a.pctLabel)}`}>
                  <i style={{ width: `${Math.max(0, Math.min(100, a.pct))}%` }} />
                  <small><span className="num">{a.pct}٪</span> {t(a.pctLabel)}</small>
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
