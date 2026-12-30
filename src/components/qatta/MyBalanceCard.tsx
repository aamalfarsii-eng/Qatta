"use client";

import type { EventBundle } from "@/types/budget";
import { invalidSettlementItems, computeBalances, computeTransfers } from "@/lib/accounting";
import { formatMoney } from "@/lib/format";
import { Card, cx } from "../ui";

/** أول ما يظهر في الحدث: كم عليك وكم لك، ولمن تحوّل أو من يحوّل لك */
export function MyBalanceCard({ bundle, meId, onOpenSettlement }: { bundle: EventBundle; meId: string | null | undefined; onOpenSettlement: () => void }) {
  const cur = bundle.event.baseCurrency;
  if (!meId || bundle.participants.length < 2) return null;
  if (invalidSettlementItems(bundle).length) return <button onClick={onOpenSettlement} className="p-3">راجع بيانات البنود قبل حساب الرصيد</button>;
  const me = computeBalances(bundle).find((b) => b.participantId === meId);
  if (!me || (me.paid === 0 && me.owed === 0 && me.carried === 0)) return null;
  const name = (id: string) => bundle.participants.find((p) => p.id === id)?.displayName ?? "—";
  const transfers = computeTransfers(bundle);
  const out = transfers.filter((t) => t.fromParticipantId === meId);
  const inn = transfers.filter((t) => t.toParticipantId === meId);
  const owe = me.net < -0.0004;
  const owed = me.net > 0.0004;

  return (
    <Card className="p-4">
      <button onClick={onOpenSettlement} className="flex w-full items-center justify-between gap-3 text-start">
        <div className="min-w-0">
          <p className="text-xs text-ink-500">{owe ? "عليك" : owed ? "لك" : "حسابك"}</p>
          <p className={cx("num text-2xl font-black", owe ? "text-over-600" : owed ? "text-save-600" : "text-ink-900")}>
            {owe || owed ? formatMoney(Math.abs(me.net), cur) : "مصفّى ✓"}
          </p>
        </div>
        {!bundle.income && <div className="min-w-0 text-left text-xs text-ink-700">
          <p>
            دفعت <b className="num">{formatMoney(me.paid, cur)}</b>
          </p>
          <p>
            نصيبك <b className="num">{formatMoney(me.owed, cur)}</b>
          </p>
          {Math.abs(me.carried) > 0.0004 && (
            <p>
              رصيد سابق <b className="num">{formatMoney(me.carried, cur)}</b>
            </p>
          )}
        </div>}
      </button>
      {(out.length > 0 || inn.length > 0) && (
        <ul className="mt-3 space-y-1 border-t border-sand-100 pt-3 text-sm">
          {out.map((t) => (
            <li key={t.toParticipantId}>
              حوّل لـ<b>{name(t.toParticipantId)}</b> <span className="num n-down font-bold">{formatMoney(t.amount, cur)}</span>
            </li>
          ))}
          {inn.map((t) => (
            <li key={t.fromParticipantId}>
              لك عند <b>{name(t.fromParticipantId)}</b> <span className="num n-up font-bold">{formatMoney(t.amount, cur)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

