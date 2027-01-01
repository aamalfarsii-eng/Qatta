"use client";
import { settlementItems } from "@/lib/income";
import { Mascot } from "@/components/art/Mascot";
import { ask, tell } from "@/lib/dialog";
import {digitsFor} from "@/lib/receiptReview";

import type { EventBundle, Settlement, Transfer } from "@/types/budget";
import { invalidSettlementItems, itemSplitIssue, computeBalances, computeTransfers, isQattaItem, organizerOf } from "@/lib/accounting";
import { currencySymbol, formatDate, formatMoney, formatNumber } from "@/lib/format";
import { nowIso, uuid } from "@/lib/ids";
import { useEffect, useState } from "react";
import { PhotoViewer } from "../PhotoViewer";
import { AmountInput, Avatar, Button, Card, EmptyState, Field, SectionTitle, Sheet, cx } from "../ui";
import { Icon } from "../Icon";
import { celebrate } from "../motion";
import { splitsV2Enabled } from "@/lib/features";
import { WeeklyReminder } from "./WeeklyReminder";
import { RemindSheet, type RemindOptions } from "./RemindSheet";

export function SettlementView({
  bundle,
  readOnly = false,
  highlightParticipantId,
  onChange,
  proofs,
  remind,
}: {
  /** يفتح «ذكّر اللي عليهم». غائب في صفحة الضيف وفي الشهر المقفل */
  remind?: RemindOptions;
  /** صورة إثبات التحويل: رفعها وفتحها (السحابة: حاوية الحدث الخاصة؛ المحلي: على الجهاز) */
  proofs?: { upload: (file: File) => Promise<string>; open: (path: string) => Promise<string> };
  bundle: EventBundle;
  readOnly?: boolean;
  highlightParticipantId?: string | null;
  onChange?: (b: EventBundle) => void;
}) {
  const { event, participants } = bundle;
  const cur = event.baseCurrency;
  const [message,setMessage]=useState("");
  // null مغلق، والنص الفارغ يفتح القائمة كلها، والمعرّف يبدأ بشخصه
  const [reminding, setReminding] = useState<string | null>(null);
  const openNow = remind?.openNow, onOpened = remind?.onOpened;
  useEffect(() => {
    if (!openNow) return;
    setReminding("");
    onOpened?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNow]);
  const balances = computeBalances(bundle);
  const transfers = computeTransfers(bundle);
  const name = (id: string) => participants.find((p) => p.id === id)?.displayName ?? "—";
  const qattaItems = settlementItems(bundle).filter(isQattaItem);
  const hasCarry = balances.some((b) => Math.abs(b.carried) > 0.0004);
  // الصندوق المشترك: كل التحويلات لمنشئ الصندوق، والزيادة تبقى رصيداً لصاحبها
  const fund = event.type === "monthly" ? organizerOf(bundle) : undefined;
  const credits = fund ? balances.filter((b) => b.participantId !== fund.id && b.net > 0.0004) : [];
  const unassigned = bundle.items.filter((i) => i.actualAmount != null && i.actualAmount !== 0 && !i.paidByParticipantId && !i.payers?.length);

  // «تم التحويل» يفتح المبلغ نفسه جاهزاً، ويمكن تعديله قبل الحفظ (تحويل جزئي مثلاً)
  const [confirming, setConfirming] = useState<{ t: Transfer; amount: number; note: string; file?: File | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [proof, setProof] = useState<string | null>(null);
  const showProof = async (path: string) => {
    // داخل التطبيق بزر رجوع، بدل نافذة جديدة ما لها رجوع في الآيفون
    try {
      setProof(await proofs!.open(path));
    } catch (e) {
      void tell(e instanceof Error ? e.message : "تعذّر فتح الصورة");
    }
  };
  const [editing, setEditing] = useState<{ id: string; amount: number } | null>(null);
  const v2 = splitsV2Enabled();
  // التحويل يدخل الرصيد فور تسجيله، ويبقى «بانتظار تأكيد المستلم» حتى يؤكده المستلم أو من يدير الحدث
  const markDone = (t: Transfer, amount: number, note = "", proofPath?: string) => {
    if (!(amount > 0)) return;
    const byRecipient = !!highlightParticipantId && highlightParticipantId === t.toParticipantId;
    const s: Settlement = {
      id: uuid(), eventId: event.id, fromParticipantId: t.fromParticipantId, toParticipantId: t.toParticipantId, amount, completedAt: nowIso(),
      ...(v2 ? { confirmation: byRecipient ? "confirmed" as const : "pending" as const, confirmedAt: byRecipient ? nowIso() : null, ...(note.trim() ? { note: note.trim().slice(0, 500) } : {}), ...(proofPath ? { proofPath } : {}) } : {}),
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
    return <EmptyState art={<Mascot mood="hello" size={140} className="mx-auto" />} title="أضف مشاركين أولاً">القطة تحتاج مشاركَين على الأقل.</EmptyState>;
  }

  return (
    <div className="space-y-4">
      {proof && <PhotoViewer urls={[proof]} onClose={() => setProof(null)} />}
      <div>
        <SectionTitle hint={fund ? `كل التحويلات تروح لـ${fund.displayName}، ومن دفع زيادة تبقى له رصيداً` : "تحويلات مقترحة لتصفية الأرصدة بأقل خطوات ممكنة"}>التحويلات المطلوبة</SectionTitle>
        {remind?.weekly && <WeeklyReminder eventId={event.id} offer={transfers.some((t) => t.fromParticipantId !== highlightParticipantId)} />}
        {transfers.length === 0 ? (
          <EmptyState art={<Mascot mood={qattaItems.length ? "party" : "think"} size={140} className="mx-auto" />} title={qattaItems.length ? "الحسابات مصفّاة" : "لا توجد مدفوعات بعد"}>
            {qattaItems.length ? "لا أحد مدين لأحد." : "سجّل المبلغ الفعلي ومن دفعه في أي بند ليظهر هنا."}
          </EmptyState>
        ) : (
          <div className="space-y-2">
            {remind && transfers.some((t) => t.fromParticipantId !== highlightParticipantId) && (
              <Button variant="secondary" size="lg" className="w-full" onClick={() => setReminding("")}><Icon name="bell" size={17} /> ذكّر اللي عليهم</Button>
            )}
            {transfers.map((t) => {
              const mine = highlightParticipantId && (t.fromParticipantId === highlightParticipantId || t.toParticipantId === highlightParticipantId);
              return (
                <Card key={t.fromParticipantId + t.toParticipantId} className={cx("p-3.5", mine && "border-saffron-500 ring-2 ring-saffron-100")}>
                  {/* من ← إلى: نقاط تمشي في اتجاه التحويل */}
                  <div className="flex items-center gap-2">
                    <span className="flex min-w-0 flex-col items-center gap-1">
                      <Avatar name={name(t.fromParticipantId)} size={40} />
                      <b className="max-w-[5.5rem] truncate text-xs">{name(t.fromParticipantId)}</b>
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col items-center">
                      <span className="num text-xl font-bold text-teal-800">{formatMoney(t.amount, cur)}</span>
                      <span className="money-flow" aria-hidden><i /><i /><i /></span>
                      <span className="sr-only">تحويل إلى</span>
                    </span>
                    <span className="flex min-w-0 flex-col items-center gap-1">
                      <Avatar name={name(t.toParticipantId)} size={40} />
                      <b className="max-w-[5.5rem] truncate text-xs">{name(t.toParticipantId)}</b>
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-sand-100 pt-2.5">
                    <button className="press inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-xs font-semibold text-ink-700 hover:bg-sand-50" onClick={()=>remind&&t.fromParticipantId!==highlightParticipantId?setReminding(t.fromParticipantId):setMessage("تذكير بتسوية "+event.name+" — "+name(t.fromParticipantId)+"، المبلغ المتبقي عليك لصالح "+name(t.toParticipantId)+" هو "+formatMoney(t.amount,cur)+". إذا تم التحويل أرسل التأكيد، وشكرًا.")}><Icon name="chat" size={14} /> تجهيز تذكير</button>
                    {!readOnly && (
                      <Button size="sm" variant="secondary" onClick={() => setConfirming({ t, amount: t.amount, note: "" })}>
                        <Icon name="tick" size={15} /> تم التحويل
                      </Button>
                    )}
                  </div>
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
            <Icon name="alert" size={15} /> {`بنود لها مبلغ مدفوع بدون تحديد من دفعه: ${unassigned.length}. لا تدخل في القطة حتى تحدد الدافع.`}
          </p>
        )}
      </div>

      {message&&<div className="space-y-2 rounded-xl bg-surface p-3"><label>راجع الرسالة قبل المشاركة<textarea className="w-full rounded-xl border p-2" rows={4} value={message} onChange={e=>setMessage(e.target.value)}/></label>
      <button className="p-2 font-bold" onClick={async()=>{try{if(navigator.share)await navigator.share({text:message});else {await navigator.clipboard.writeText(message);void tell("نُسخ التذكير")}}catch(e){if((e as Error).name!=="AbortError")void tell("انسخ النص يدويًا")}}}>مشاركة أو نسخ</button>
      <button className="p-2" onClick={()=>setMessage("")}>إغلاق</button></div>}
      <Card className="overflow-hidden">
        <div className="border-b border-sand-100 px-4 py-3 font-bold">أرصدة المشاركين</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-sand-50 text-xs text-ink-500">
              <tr>
                <th className="px-3 py-2 text-start font-semibold">المشارك</th>
                {hasCarry && <th className="px-1.5 py-2 text-left font-semibold">رصيد سابق</th>}
                <th className="px-1.5 py-2 text-left font-semibold">دفع</th>
                <th className="px-1.5 py-2 text-left font-semibold">عليه</th>
                <th className="px-3 py-2 text-left font-semibold">الصافي ({currencySymbol(cur)})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand-100">
              {balances.filter((b) => !participants.find((p) => p.id === b.participantId)?.removedAt || Math.abs(b.net) > 0.004).map((b) => (
                <tr key={b.participantId} className={cx(highlightParticipantId === b.participantId && "bg-saffron-100/50")}>
                  <td className="px-3 py-2.5 font-semibold"><span className="flex items-center gap-2"><Avatar name={b.displayName} size={26} /><span className="min-w-0 truncate">{b.displayName}</span></span></td>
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
        {!!bundle.income?.length && <p className="px-4 pb-2 text-xs text-ink-500">الدخل محسوب هنا: من استلمه ينقص من مدفوعه، ولكل شريك نصيبه منه حسب حصته.</p>}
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
                  {s.proofPath && proofs && (
                    <button type="button" onClick={() => void showProof(s.proofPath!)} className="mt-0.5 inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-teal-700 hover:underline">
                      <Icon name="camera" size={14} /> صورة التحويل
                    </button>
                  )}
                </span>
                {!readOnly && (
                  <span className="flex shrink-0 flex-wrap justify-end gap-3">
                    {s.confirmation === "pending" && (
                      <button onClick={() => confirmReceipt(s.id)} className="min-h-9 text-xs font-bold text-save-600 hover:underline">
                        {highlightParticipantId === s.toParticipantId ? "تأكيد الاستلام" : "تأكيد نيابةً عنه"}
                      </button>
                    )}
                    <button onClick={() => setEditing({ id: s.id, amount: s.amount })} className="min-h-9 text-xs font-semibold text-teal-700 hover:underline">
                      تعديل المبلغ
                    </button>
                    <button onClick={() => undo(s.id)} className="min-h-9 px-1 text-xs text-ink-500 hover:text-over-600">
                      تراجع
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {remind && <RemindSheet bundle={bundle} meId={highlightParticipantId} options={remind} first={reminding} open={reminding !== null} onClose={() => setReminding(null)} />}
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
            {v2 && proofs && (
              <Field label="صورة التحويل (اختياري)" hint="لقطة من تطبيق البنك. يراها أعضاء الحدث فقط.">
                <label className="press flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-sand-300 px-3 text-sm">
                  <Icon name="camera" size={18} />
                  <span className="min-w-0 truncate">{confirming.file ? confirming.file.name : "اختر صورة"}</span>
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0] ?? null; e.target.value = ""; setConfirming((c) => (c ? { ...c, file: f } : c)); }} />
                </label>
              </Field>
            )}
            <Button
              size="lg"
              className="w-full"
              disabled={!(confirming.amount > 0) || busy}
              onClick={async (e) => {
                const at = { x: e.clientX, y: e.clientY };
                if(confirming.amount>confirming.t.amount&&!(await ask("المبلغ أكبر من المطلوب. هل تريد تسجيل الزيادة؟")))return;
                let proofPath: string | undefined;
                if (confirming.file && proofs) {
                  setBusy(true);
                  try { proofPath = await proofs.upload(confirming.file); }
                  catch (err) { setBusy(false); if (!(await ask((err instanceof Error ? err.message : "تعذّر رفع الصورة") + ". حفظ التحويل بدون صورة؟"))) return; }
                  setBusy(false);
                }
                markDone(confirming.t, confirming.amount, confirming.note, proofPath);
                setConfirming(null);
                // احتفال صغير بكل تحويل، وأكبر لما تكتمل القطة كلها
                celebrate(at.x || undefined, at.y || undefined);
                if (transfers.length === 1 && confirming.amount >= confirming.t.amount - 0.004) window.setTimeout(() => celebrate(), 420);
              }}
            >
              {busy ? "جارٍ رفع الصورة…" : "حفظ التحويل"}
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
              onClick={async () => {
                if(!(editing.amount>0)&&!(await ask("حذف التحويل المسجل وإعادة حساب الرصيد؟")))return;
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

