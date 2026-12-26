"use client";

// مقارنة عروض المقاولين لنفس العمل: السعر والمدة والضمان والدفعة المقدمة جنبًا إلى جنب، ثم اختيار العرض

import type { ReactNode } from "react";
import { formatMoney } from "@/lib/format";
import { bestOf, quoteNotes, quoteNumber, quoteState } from "@/lib/quotes";
import { Badge, Button, cx } from "../ui";

interface Offer {
  id: string;
  title: string;
  kind: string;
  body: string;
  amount: number | null;
  phase: string | null;
  contractor?: string | null;
}

export function QuoteCompare<T extends Offer>({ work, phase, offers, currency, busy, file, onChoose, onContract, onEdit }: {
  work: string;
  phase: string;
  offers: T[];
  currency: string;
  busy: boolean;
  /** مرفق العرض إن وجد */
  file: (o: T) => ReactNode;
  onChoose: (winner: string | null) => void;
  onContract: (o: T) => void;
  onEdit: (o: T) => void;
}) {
  const best = bestOf(offers);
  const winner = offers.find((o) => quoteState(o.body) === "مختار");
  const low = offers[0].amount!;
  const tile = (label: string, value: string | null, note: string | null, top: boolean) => (
    <div className={cx("rounded-lg p-2", top ? "bg-save-600/10" : "bg-sand-50")}>
      <dt className="text-2xs text-ink-500">{label}</dt>
      <dd className={cx("text-sm font-bold", top ? "text-save-600" : "text-ink-900")}>
        <bdi className="num">{value ?? "—"}</bdi>
        {note && <span className={cx("block text-2xs font-semibold", top ? "text-save-600" : "text-ink-500")}>{note}</span>}
      </dd>
    </div>
  );
  return (
    <details className="mb-3 rounded-2xl bg-teal-50 p-3" open={offers.length > 1 && !winner}>
      <summary className="cursor-pointer break-words font-bold text-teal-900">
        <bdi>{work}</bdi> · {phase} · {offers.length === 1 ? "عرض واحد" : `${offers.length} عروض`}
        {winner && <span className="block text-xs font-semibold text-save-600">اخترت عرض <bdi>{winner.contractor}</bdi></span>}
      </summary>
      {offers.length === 1 && <p className="mt-2 text-xs text-ink-500">أضف عرضًا ثانيًا بنفس اسم العمل والمرحلة لتظهر المقارنة.</p>}
      <ul className="mt-2 space-y-2">
        {offers.map((o) => {
          const notes = quoteNotes(o.body);
          const mine = o.id === winner?.id;
          const days = quoteNumber(o.body, "days"), months = quoteNumber(o.body, "warranty"), advance = quoteNumber(o.body, "advance");
          const cheapest = best.price === o.amount, fastest = days != null && days === best.days, longest = months != null && months === best.warranty;
          return (
            <li key={o.id} className="rounded-xl bg-surface p-3">
              <div className="flex flex-wrap items-center gap-2">
                <b className="min-w-0 flex-1 break-words"><bdi>{o.contractor}</bdi></b>
                {mine && <Badge tone="save">العرض المختار</Badge>}
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {tile("السعر", formatMoney(o.amount!, currency), cheapest ? "الأقل" : o.amount! > low ? `أعلى بـ ${formatMoney(o.amount! - low, currency)}` : null, cheapest)}
                {tile("المدة", days == null ? null : `${days} يوم`, fastest ? "الأسرع" : null, fastest)}
                {tile("الضمان", months == null ? null : `${months} شهر`, longest ? "الأطول" : null, longest)}
                {tile("المقدّم", advance == null ? null : `${advance}%`, null, false)}
              </dl>
              {notes && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-ink-700">{notes}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {mine ? (
                  <>
                    <Button size="sm" className="min-h-11" disabled={busy} onClick={() => onContract(o)}>إعداد مسودة عقد</Button>
                    <Button size="sm" variant="ghost" className="min-h-11" disabled={busy} onClick={() => onChoose(null)}>إلغاء الاختيار</Button>
                  </>
                ) : (
                  <Button size="sm" variant="secondary" className="min-h-11" disabled={busy} onClick={() => onChoose(o.id)}>اختيار هذا العرض</Button>
                )}
                <Button size="sm" variant="ghost" className="min-h-11" disabled={busy} onClick={() => onEdit(o)}>تعديل</Button>
                {file(o)}
              </div>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
