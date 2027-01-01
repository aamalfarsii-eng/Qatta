"use client";

import type { ItemPayer, ItemSplitRule, Participant, SplitMode } from "@/types/budget";
import { useState } from "react";
import { money, splitCentsByWeight } from "@/lib/accounting";
import { formatMoney } from "@/lib/format";
import { AmountInput, Field, Segmented, Select, cx } from "../ui";

/** طريقة التقسيم: بالحصص (الافتراضي)، مبالغ محددة، أو نسب. يُعرض داخل «تفاصيل» البند */
export function SplitEditor({
  participants,
  excluded,
  rule,
  onChange,
  amount,
  currency,
  precision,
}: {
  participants: Participant[];
  excluded: string[];
  rule: ItemSplitRule | null;
  onChange: (r: ItemSplitRule | null) => void;
  amount: number | null;
  currency: string;
  precision: number;
}) {
  const [attendance, setAttendance] = useState<Record<string,{days:number;weight:number}>>({});
  const mode: SplitMode = rule?.mode ?? "weight";
  const sharing = participants.filter((p) => !excluded.includes(p.id));
  const shares = rule?.shares ?? {};
  const { toCents, fromCents } = money(currency);
  const target = mode === "percent" ? 100 : amount ?? 0;
  const total = mode === "percent"
    ? sharing.reduce((a, p) => a + Math.round((Number(shares[p.id]) || 0) * 100), 0) / 100
    : fromCents(sharing.reduce((a, p) => a + toCents(Number(shares[p.id]) || 0), 0));
  const left = mode === "percent" ? Math.round((target - total) * 100) / 100 : fromCents(toCents(target) - toCents(total));
  const setMode = (m: SplitMode) => {
    if (m === "weight") return onChange(null);
    // بداية مفيدة: توزيع متساوٍ يعدّله المستخدم
    const n = sharing.length || 1;
    const seed: Record<string, number> = {};
    if (m === "percent") {
      const units = Math.floor(10000 / n);
      sharing.forEach((p, i) => (seed[p.id] = (units + (i < 10000 - units * n ? 1 : 0)) / 100));
    } else {
      const all = toCents(amount ?? 0);
      const base = Math.floor(all / n);
      sharing.forEach((p, i) => (seed[p.id] = fromCents(base + (i < all - base * n ? 1 : 0))));
    }
    onChange({ mode: m, shares: seed });
  };
  return (
    <Field group label="طريقة التقسيم" hint={mode === "weight" ? "حسب حصة كل مشارك" : undefined}>
      <Segmented<SplitMode>
        value={mode}
        onChange={setMode}
        options={[
          { value: "weight", label: "بالحصص" },
          { value: "amount", label: "مبالغ" },
          { value: "percent", label: "نسب %" },
        ]}
      />
      {sharing.length > 1 && !!amount && (
        <details className="mt-2 rounded-xl bg-sand-50 p-3 text-sm">
          <summary className="cursor-pointer py-2 font-bold">قسمة حسب الأيام وأفراد العائلة</summary>
          <p className="my-2 leading-relaxed">نضرب الأيام في الحصص. مثال لحصة الطفل 0.5 ولعائلة من بالغين وطفل 2.5. تُحفظ المبالغ لهذا البند فقط.</p>
          {sharing.map(p => {
            const line = attendance[p.id] ?? {days:1,weight:p.weight};
            return <div key={p.id} className="mb-2 grid grid-cols-3 items-end gap-2">
              <b className="break-words py-2" translate="no">{p.displayName}</b>
              {(["days","weight"] as const).map(k => <label key={k}>
                <span>{k==="days" ? "الأيام" : "الحصص"}</span>
                <AmountInput value={line[k]} precision={k==="days"?0:2}
                  onCommit={v=>setAttendance(prev=>({...prev,[p.id]:{...line,...prev[p.id],[k]:Math.max(0,v??0)}}))}/>
              </label>)}
            </div>;
          })}
          <button type="button" className="btn-primary min-h-11 w-full rounded-xl px-2 font-semibold"
            disabled={!sharing.some(p=>attendance[p.id] ? attendance[p.id].days*attendance[p.id].weight>0 : p.weight>0)}
            onClick={()=>{
              const result=splitCentsByWeight(toCents(amount),sharing.map(p=>{
                const line=attendance[p.id];
                return {id:p.id,weight:line?line.days*line.weight:p.weight};
              }));
              if(result.size) onChange({mode:"amount",shares:Object.fromEntries(Array.from(result,([id,v])=>[id,fromCents(v)]))});
            }}>تطبيق ومراجعة المبالغ</button>
        </details>
      )}
      {mode !== "weight" && (
        <div className="mt-2 space-y-1.5">
          {sharing.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-semibold">{p.displayName}</span>
              <span className="w-28 shrink-0">
                <AmountInput
                  ariaLabel={`نصيب ${p.displayName}`}
                  precision={mode === "percent" ? 2 : precision}
                  value={shares[p.id] ?? null}
                  nullable
                  onCommit={(v) => onChange({ mode, shares: { ...shares, [p.id]: v ?? 0 } })}
                  className="h-10"
                />
              </span>
              <span className="w-8 text-xs text-ink-500">{mode === "percent" ? "%" : currency}</span>
            </label>
          ))}
          <p role="status" className={cx("text-xs font-semibold", left === 0 ? "n-up" : "n-down")}>
            {left === 0
              ? "المجموع مطابق"
              : left < 0
                ? mode === "percent"
                  ? `المجموع يزيد ${Number((-left).toFixed(4))}% عن 100%`
                  : `المجموع يزيد ${formatMoney(-left, currency)} عن المبلغ`
                : mode === "percent"
                  ? `المتبقي ${left}% حتى يصل المجموع 100%`
                  : `المتبقي ${formatMoney(left, currency)} حتى يطابق المبلغ`}
          </p>
        </div>
      )}
    </Field>
  );
}

/** دافع واحد أو عدة دافعين بمبالغ */
export function PayersEditor({
  participants,
  meParticipantId,
  paidBy,
  setPaidBy,
  payers,
  setPayers,
  amount,
  currency,
  precision,
  allowMulti = true,
  refund = false,
}: {
  /** المبلغ مسترجع: نسأل عمّن استلم بدل من دفع */
  refund?: boolean;
  allowMulti?: boolean;
  participants: Participant[];
  meParticipantId?: string | null;
  paidBy: string;
  setPaidBy: (id: string) => void;
  payers: ItemPayer[] | null;
  setPayers: (p: ItemPayer[] | null) => void;
  amount: number | null;
  currency: string;
  precision: number;
}) {
  const { toCents, fromCents } = money(currency);
  const multi = !!payers;
  const label = (p: Participant) => p.displayName + (p.id === meParticipantId ? " (أنت)" : "");
  if (!multi) {
    return (
      <Field label={refund ? "مين استلم المبلغ؟" : "مين دفع؟"}>
        <div className="flex gap-2">
          <Select value={paidBy} onChange={(e) => setPaidBy(e.target.value)} className="min-w-0 flex-1">
            <option value="">— لم يُحدد —</option>
            {participants.map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}
          </Select>
          {allowMulti && participants.length > 1 && (
            <button
              type="button"
              className="shrink-0 rounded-xl bg-sand-100 px-3 text-xs font-bold text-teal-800"
              onClick={() => setPayers(paidBy ? [{ participantId: paidBy, amount: amount ?? 0 }] : [])}
            >
              {refund ? "أكثر من مستلم" : "أكثر من دافع"}
            </button>
          )}
        </div>
      </Field>
    );
  }
  const list = payers!;
  const left = fromCents(toCents(amount ?? 0) - list.reduce((a, p) => a + toCents(p.amount || 0), 0));
  const used = new Set(list.map((p) => p.participantId));
  return (
    <Field group label={refund ? "المستلمون" : "الدافعون"} hint={refund ? "سجّل ما استلمه كل شخص من المبلغ المسترجع" : "سجّل ما دفعه كل شخص من هذا البند"}>
      <div className="space-y-1.5">
        {list.map((row, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <Select
              aria-label="الدافع"
              value={row.participantId}
              onChange={(e) => setPayers(list.map((r, i) => (i === idx ? { ...r, participantId: e.target.value } : r)))}
              className="min-w-0 flex-1 pe-6 text-sm"
            >
              {participants.filter((p) => p.id === row.participantId || !used.has(p.id)).map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}
            </Select>
            <span className="w-24 shrink-0">
              <AmountInput ariaLabel="المبلغ المدفوع" precision={precision} value={row.amount} onCommit={(v) => setPayers(list.map((r, i) => (i === idx ? { ...r, amount: v ?? 0 } : r)))} className="h-10" />
            </span>
            <button type="button" aria-label="إزالة الدافع" className="px-1 text-over-600" onClick={() => setPayers(list.filter((_, i) => i !== idx))}>✕</button>
          </div>
        ))}
        <div className="flex items-center justify-between gap-2">
          {participants.some((p) => !used.has(p.id)) && (
            <button
              type="button"
              className="text-xs font-bold text-teal-700"
              onClick={() => {
                const next = participants.find((p) => !used.has(p.id))!;
                setPayers([...list, { participantId: next.id, amount: left > 0 ? left : 0 }]);
              }}
            >
              {refund ? "+ مستلم آخر" : "+ دافع آخر"}
            </button>
          )}
          <button
            type="button"
            className="text-xs text-ink-500 underline"
            onClick={() => {
              setPaidBy(list[0]?.participantId ?? paidBy);
              setPayers(null);
            }}
          >
            {refund ? "مستلم واحد" : "دافع واحد"}
          </button>
        </div>
        <p role="status" className={cx("text-xs font-semibold", left === 0 ? "n-up" : "n-down")}>
          {left === 0 ? (refund ? "مجموع المستلمين مطابق للمبلغ" : "مجموع الدافعين مطابق للمبلغ") : `الفرق ${formatMoney(left, currency)} عن المبلغ`}
        </p>
      </div>
    </Field>
  );
}
