"use client";
import {digitsFor} from "@/lib/receiptReview";

import type { EventBundle, Settlement, Transfer } from "@/types/budget";
import { invalidSettlementItems, itemSplitIssue, computeBalances, computeTransfers, isQattaItem, organizerOf } from "@/lib/accounting";
import { currencySymbol, formatDate, formatMoney, formatNumber } from "@/lib/format";
import { nowIso, uuid } from "@/lib/ids";
import { ArtAnchor, ArtShell, ArtTwoBoats } from "../art/SeaArt";
import { useState } from "react";
import { AmountInput, Button, Card, EmptyState, Field, SectionTitle, Sheet, cx } from "../ui";
import { Icon } from "../Icon";
import { splitsV2Enabled } from "@/lib/features";

export function SettlementView({
  bundle,
  readOnly = false,
  highlightParticipantId,
  onChange,
}: {
  bundle: EventBundle;
  readOnly?: boolean;
  highlightParticipantId?: string | null;
  onChange?: (b: EventBundle) => void;
}) {
  const { event, participants } = bundle;
  const cur = event.baseCurrency;
  const [message,setMessage]=useState("");
  const balances = computeBalances(bundle);
  const transfers = computeTransfers(bundle);
  const name = (id: string) => participants.find((p) => p.id === id)?.displayName ?? "—";
  const qattaItems = bundle.items.filter(isQattaItem);
  const hasCarry = balances.some((b) => Math.abs(b.carried) > 0.0004);
  // الصندوق المشترك: كل التحويلات لمنشئ الصندوق، والزيادة تبقى رصيداً لصاحبها
  const fund = event.type === "monthly" ? organizerOf(bundle) : undefined;
  const credits = fund ? balances.filter((b) => b.participantId !== fund.id && b.net > 0.0004) : [];
  const unassigned = bundle.items.filter((i) => i.actualAmount != null && i.actualAmount !== 0 && !i.paidByParticipantId && !i.payers?.length);

  // «تم التحويل» يفتح المبلغ نفسه جاهزاً، ويمكن تعديله قبل الحفظ (تحويل جزئي مثلاً)
  const [confirming, setConfirming] = useState<{ t: Transfer; amount: number; note: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; amount: number } | null>(null);
  const v2 = splitsV2Enabled();
  // التحويل يدخل الرصيد فور تسجيله، ويبقى «بانتظار تأكيد المستلم» حتى يؤكده المستلم أو من يدير الحدث
  const markDone = (t: Transfer, amount: number, note = "") => {
    if (!(amount > 0)) return;
    const byRecipient = !!highlightParticipantId && highlightParticipantId === t.toParticipantId;
    const s: Settlement = {
      id: uuid(), eventId: event.id, fromParticipantId: t.fromParticipantId, toParticipantId: t.toParticipantId, amount, completedAt: nowIso(),
      ...(v2 ? { confirmation: byRecipient ? "confirmed" as const : "pending" as const, confirmedAt: byRecipient ? nowIso() : null, ...(note.trim() ? { note: note.trim().slice(0, 500) } : {}) } : {}),
    };
    onChange?.({ ...bundle, settlements: [...bundle.settlements, s] });
  };
  const confirmReceipt = (id: string) =>
    onChange?.({ ...bundle, settlements: bundle.settlements.map((s) => (s.id === id ? { ...s, confirmation: "confirmed", confirmedAt: nowIso() } : s)) });
  const undo = (id: string) => onChange?.({ ...bundle, settlements: bundle.settlements.filter((s) => s.id !== id) });
  const editAmount = (id: string, amount: number) => {
    if (!(amount > 0)) return undo(id);
    onChange?.({ ...bundle, settlements: bundle.settlements.map((s) => (s.id === id ? { ...s, amount } : s)) });
  };

  const invalid=invalidSettlementItems(bundle);
  if(invalid.length) return <div role="alert" className="rounded-xl border p-4"><strong>التسوية معلّقة</strong><p>راجع الدافع والمشاركين في هذه البنود من الميزانية. لازم يكون الدافع موجود، ويشارك في كل بند شخص واحد على الأقل بحصة موجبة.</p><ul>{invalid.map(i=>{const why="splitRule" in i||"payers" in i||"paidByParticipantId" in i?itemSplitIssue(i as never,participants):null;return <li key={i.id} className="break-words">• {i.title}{why?<span className="text-xs text-ink-500"> — {why}</span>:null}</li>})}</ul></div>;
  if (participants.length < 2) {
    return <EmptyState art={<ArtTwoBoats />} title="أضف مشاركين أولاً">القطة تحتاج مشاركَين على الأقل.</EmptyState>;
  }

  return (
    <div className="space-y-4">
      <div>
        <SectionTitle hint={fund ? `كل التحويلات تروح لـ${fund.displayName}، ومن دفع زيادة تبقى له رصيداً` : "تحويلات مقترحة لتصفية الأرصدة بأقل خطوات ممكنة"}>التحويلات المطلوبة</SectionTitle>
        {transfers.length === 0 ? (
          <EmptyState art={qattaItems.length ? <ArtAnchor /> : <ArtShell />} title={qattaItems.length ? "الحسابات مصفّاة" : "لا توجد مدفوعات بعد"}>
            {qattaItems.length ? "لا أحد مدين لأحد." : "سجّل المبلغ الفعلي ومن دفعه في أي بند ليظهر هنا."}
          </EmptyState>
        ) : (
          <div className="space-y-2">
            {transfers.map((t) => {
              const mine = highlightParticipantId && (t.fromParticipantId === highlightParticipantId || t.toParticipantId === highlightParticipantId);
              return (
                <Card key={t.fromParticipantId + t.toParticipantId} className={cx("flex items-center gap-3 p-3", mine && "border-saffron-500 ring-2 ring-saffron-100")}>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline gap-x-1.5 text-sm">
                      <b>{name(t.fromParticipantId)}</b>
                      <span className="text-ink-500">يحوّل إلى ←</span>
                      <b>{name(t.toParticipantId)}</b>
                    </p>
                    <p className="num text-lg font-black text-teal-800">{formatMoney(t.amount, cur)}</p>
                    <button className="text-xs underline py-2" onClick={()=>setMessage("تذكير بتسوية "+event.name+" — "+name(t.fromParticipantId)+"، المبلغ المتبقي عليك لصالح "+name(t.toParticipantId)+" هو "+formatMoney(t.amount,cur)+". إذا تم التحويل أرسل التأكيد، وشكرًا.")}>تجهيز تذكير</button>
                  </div>
                  {!readOnly && (
                    <Button size="sm" variant="secondary" onClick={() => setConfirming({ t, amount: t.amount, note: "" })}>
                      <Icon name="tick" size={15} /> تم التحويل
                    </Button>
                  )}
                </Card>
              );
            })}
          </div>
        )}
        {credits.length > 0 && (
          <div className="mt-2 rounded-xl bg-save-50 px-3 py-2 text-xs text-save-600">
            <span className="font-semibold">رصيد لهم ينتقل للشهر الجاي: </span>
            {credits.map((c, i) => (
              <span key={c.participantId}>
                {i > 0 && "، "}
                {c.displayName} <span className="num font-bold">+{formatMoney(c.net, cur)}</span>
              </span>
            ))}
          </div>
        )}
        {unassigned.length > 0 && (
          <p className="mt-2 rounded-xl bg-saffron-100 px-3 py-2 text-xs text-saffron-800">
            <Icon name="alert" size={15} /> {unassigned.length} بند له مبلغ فعلي بدون تحديد من دفعه — لن يدخل في القطة حتى تحدد الدافع.
          </p>
        )}
      </div>

      {message&&<div className="space-y-2 rounded-xl bg-surface p-3"><label>راجع الرسالة قبل المشاركة<textarea className="w-full rounded-xl border p-2" rows={4} value={message} onChange={e=>setMessage(e.target.value)}/></label>
      <button className="p-2 font-bold" onClick={async()=>{try{if(navigator.share)await navigator.share({text:message});else {await navigator.clipboard.writeText(message);alert("نُسخ التذكير")}}catch(e){if((e as Error).name!=="AbortError")alert("انسخ النص يدويًا")}}}>مشاركة أو نسخ</button>
      <button className="p-2" onClick={()=>setMessage("")}>إغلاق</button></div>}
      <Card className="overflow-hidden">
        <div className="border-b border-sand-100 px-4 py-3 font-bold">أرصدة المشاركين</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-sand-50 text-xs text-ink-500">
              <tr>
                <th className="px-3 py-2 text-right font-semibold">المشارك</th>
                {hasCarry && <th className="px-1.5 py-2 text-left font-semibold">رصيد سابق</th>}
                <th className="px-1.5 py-2 text-left font-semibold">دفع</th>
                <th className="px-1.5 py-2 text-left font-semibold">عليه</th>
                <th className="px-3 py-2 text-left font-semibold">الصافي ({currencySymbol(cur)})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand-100">
              {balances.map((b) => (
                <tr key={b.participantId} className={cx(highlightParticipantId === b.participantId && "bg-saffron-100/50")}>
                  <td className="px-3 py-2.5 font-semibold">{b.displayName}</td>
                  {hasCarry && (
                    <td className={cx("whitespace-nowrap px-1.5 py-2.5 text-left", b.carried > 0.0004 ? "text-save-600" : b.carried < -0.0004 ? "text-over-600" : "text-ink-500")}>
                      <span className="num">
                        {b.carried > 0.0004 ? "+" : ""}
                        {formatNumber(b.carried)}
                      </span>
                    </td>
                  )}
                  <td className="whitespace-nowrap px-1.5 py-2.5 text-left">
                    <span className="num">{formatNumber(b.paid)}</span>
                  </td>
                  <td className="whitespace-nowrap px-1.5 py-2.5 text-left">
                    <span className="num">{formatNumber(b.owed)}</span>
                  </td>
                  <td className={cx("whitespace-nowrap px-3 py-2.5 text-left font-bold", b.net > 0.0004 ? "text-save-600" : b.net < -0.0004 ? "text-over-600" : "text-ink-500")}>
                    <span className="num">
                      {b.net > 0.0004 ? "+" : ""}
                      {formatNumber(b.net)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-sand-100 px-4 py-2 text-xs text-ink-500">الصافي = {hasCarry ? "الرصيد السابق + " : ""}المدفوع − المستحق (بالحصص بعد الاستبعاد) ± التحويلات المنفذة. الموجب له، والسالب عليه.</p>
      </Card>

      {bundle.settlements.length > 0 && (
        <Card>
          <div className="border-b border-sand-100 px-4 py-3 font-bold">تحويلات منفّذة</div>
          <ul className="divide-y divide-sand-100">
            {bundle.settlements.map((s) => (
              <li key={s.id} className="is-done flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span>
                  <Icon name="check" size={17} className="stamp me-1.5 text-save-600" />
                  {name(s.fromParticipantId)} ← {name(s.toParticipantId)} <span className="num font-bold">{formatMoney(s.amount, cur)}</span>
                  <span className="block text-xs text-ink-500">{formatDate(s.completedAt)}</span>
                  {s.confirmation === "pending" && <span className="block text-xs font-semibold text-saffron-800">بانتظار تأكيد {name(s.toParticipantId)} للاستلام</span>}
                  {s.confirmation === "confirmed" && s.confirmedAt && <span className="block text-xs text-save-600">أكد الاستلام {formatDate(s.confirmedAt)}</span>}
                  {s.note && <span className="block break-words text-xs text-ink-500">{s.note}</span>}
                </span>
                {!readOnly && (
                  <span className="flex shrink-0 flex-wrap justify-end gap-3">
                    {s.confirmation === "pending" && (
                      <button onClick={() => confirmReceipt(s.id)} className="text-xs font-bold text-save-600 hover:underline">
                        {highlightParticipantId === s.toParticipantId ? "تأكيد الاستلام" : "تأكيد نيابةً عنه"}
                      </button>
                    )}
                    <button onClick={() => setEditing({ id: s.id, amount: s.amount })} className="text-xs font-semibold text-teal-700 hover:underline">
                      تعديل المبلغ
                    </button>
                    <button onClick={() => undo(s.id)} className="text-xs text-ink-500 hover:text-over-600">
                      تراجع
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Sheet open={!!confirming} onClose={() => setConfirming(null)} title="تم التحويل">
        {confirming && (
          <div className="space-y-4">
            <p className="text-sm">
              <b>{name(confirming.t.fromParticipantId)}</b> <span className="text-ink-500">حوّل إلى</span> <b>{name(confirming.t.toParticipantId)}</b>
            </p>
            <Field label="المبلغ المحوّل" hint={`المطلوب ${formatMoney(confirming.t.amount, cur)}. إذا حوّل جزءاً، اكتب ما حوّله والباقي يبقى مطلوباً.`}>
              <AmountInput precision={digitsFor(cur)} value={confirming.amount} onCommit={(v) => setConfirming((c) => (c ? { ...c, amount: v ?? 0 } : c))} ariaLabel="المبلغ المحوّل" className="h-12 text-lg" />
            </Field>
            {v2 && (
              <Field label="رقم العملية أو ملاحظة (اختياري)" hint="يساعد المستلم على مطابقة التحويل قبل تأكيده">
                <input className="h-11 w-full rounded-xl border border-sand-200 bg-surface px-3" maxLength={500} value={confirming.note} onChange={(e) => setConfirming((c) => (c ? { ...c, note: e.target.value } : c))} />
              </Field>
            )}
            <Button
              size="lg"
              className="w-full"
              disabled={!(confirming.amount > 0)}
              onClick={() => {
                if(confirming.amount>confirming.t.amount&&!confirm("المبلغ أكبر من المطلوب. هل تريد تسجيل الزيادة؟"))return;
                markDone(confirming.t, confirming.amount, confirming.note);
                setConfirming(null);
              }}
            >
              حفظ التحويل
            </Button>
          </div>
        )}
      </Sheet>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title="تعديل مبلغ التحويل">
        {editing && (
          <div className="space-y-4">
            <Field label="المبلغ" hint="يتحدث الصافي والتحويلات المطلوبة عند الكل مباشرة.">
              <AmountInput precision={digitsFor(cur)} value={editing.amount} onCommit={(v) => setEditing((e) => (e ? { ...e, amount: v ?? 0 } : e))} ariaLabel="مبلغ التحويل" className="h-12 text-lg" />
            </Field>
            <Button
              size="lg"
              className="w-full"
              onClick={() => {
                if(!(editing.amount>0)&&!confirm("حذف التحويل المسجل وإعادة حساب الرصيد؟"))return;
                editAmount(editing.id, editing.amount);
                setEditing(null);
              }}
            >
              {editing.amount > 0 ? "حفظ" : "حذف التحويل"}
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

