"use client";

import type { PaidBy } from "@/lib/paidBy";
import { formatDate, formatMoney } from "@/lib/format";
import { t as tr } from "@/lib/i18n";
import { Sheet } from "../ui";

/** كل ما دفعه مشارك في هذا الحدث أو المشروع أو الشهر، بندًا بندًا */
export function PaidBySheet({ name, paid, currency, onClose }: { name: string; paid: PaidBy | null; currency: string; onClose: () => void }) {
  const fmt = (n: number) => formatMoney(n, currency);
  return (
    <Sheet open={!!paid} onClose={onClose} title={tr("وش دفع {name}", { name })}>
      {paid && (
        <div className="space-y-4">
          <p className="flex items-baseline justify-between gap-3 rounded-2xl bg-teal-50 px-4 py-3">
            <span className="text-sm text-ink-700">إجمالي ما دفعه</span>
            <b className="num text-lg text-ink-900">{fmt(paid.total)}</b>
          </p>
          {paid.groups.map((g) => (
            <section key={g.name}>
              <h3 className="flex items-baseline justify-between gap-3 text-sm font-bold text-ink-900">
                <span className="min-w-0 break-words">{g.name}</span>
                {paid.groups.length > 1 && <span className="num shrink-0 text-teal-800">{fmt(g.total)}</span>}
              </h3>
              <ul className="mt-1 divide-y divide-sand-200">
                {g.lines.map((l) => (
                  <li key={l.item.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-ink-900">{l.title}</p>
                      <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-ink-500">
                        <span>{formatDate(l.date)}</span>
                        {l.item.vendor && l.item.vendor !== l.title && <span>{l.item.vendor}</span>}
                      </p>
                      {l.whole != null && <p className="text-xs text-ink-500">{tr("دفع جزء من {v}", { v: fmt(l.whole) })}</p>}
                      {l.amount < 0 && !l.income && <p className="text-xs text-save-600">مبلغ مسترجع</p>}
                      {l.invalid && <p className="text-xs text-over-600">بيانات البند ناقصة، وما دخل في الحساب</p>}
                    </div>
                    <span className="num shrink-0 text-sm font-semibold text-ink-900">{fmt(l.amount)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {paid.transfers.length > 0 && (
            <section>
              <h3 className="text-sm font-bold text-ink-900">تحويلات القطة</h3>
              <ul className="mt-1 divide-y divide-sand-200">
                {paid.transfers.map((t) => (
                  <li key={t.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-ink-900">{t.out ? tr("حوّل إلى {name}", { name: t.other }) : tr("استلم من {name}", { name: t.other })}</p>
                      <p className="mt-0.5 text-xs text-ink-500">{formatDate(t.date)}</p>
                    </div>
                    <span className="num shrink-0 text-sm font-semibold text-ink-900">{fmt(t.amount)}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-ink-500">التحويلات بين المشاركين، وما تنحسب ضمن إجمالي ما دفعه.</p>
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}
