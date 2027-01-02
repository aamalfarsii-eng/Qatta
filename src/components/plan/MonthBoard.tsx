"use client";

import { Mascot } from "@/components/art/Mascot";
import {copyLineTo,missingCaps,savingTips,SHARED_SHARE_NOTE,spendingAlerts,upcomingFixed} from "@/lib/plan";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { LineKind, MoneyLine, MoneyLineEntry } from "@/types/plan";
import { uuid } from "@/lib/ids";
import { ask } from "@/lib/dialog";
import { LINE_KIND_LABELS } from "@/types/plan";
import {
  buildClose,
  closePreview,
  closeTransfersOf,
  futureCopies,
  isClosed,
  makeTransfer,
  monthOf,
  monthTotals,
  untilPayday,
  newLine,
  reopen,
  reopenIssue,
  transfersIssue,
  savingStatus,
  startMonth,
  isYearClosed,
} from "@/lib/plan";
import { participantSummary } from "@/lib/accounting";
import { addMonths, formatMonth, monthKeyOf, monthView, prevMonthKey } from "@/lib/monthly";
import { WaveRule } from "../art/SeaArt";
import { AmountInput, Badge, Button, canAutoFocus, Card, DeleteIcon, EmptyState, Field, Segmented, Select, Sheet, TextInput, Toggle, cx } from "../ui";
import { QuickPad } from "../events/QuickPad";
import { Envelope } from "./Envelope";
import { clipboardText, padAmount } from "@/lib/quickAdd";
import { guessLine } from "@/lib/spendGuess";
import { parseBankSms, smsNote, type BankSms } from "@/lib/bankSms";
import { useRate } from "../budget/useRate";
import { buddyReact } from "@/lib/companion";
import { formatAmount } from "@/lib/format";
import type { PlanCtx } from "./PlanHome";
import { Icon, IconChip } from "../Icon";
import { dateLocale } from "@/lib/i18n";

const KIND_HINTS: Record<LineKind, string> = {
  income: "الراتب يتكرر كل شهر، والحوالات والدخل الإضافي لهذا الشهر بس",
  fixed: "نفس المبلغ كل شهر، وتنتقل للشهر الجاي لحالها",
  variable: "المويا اللي تتحرك مصروف متغير بسقفه، والساكنة التزام ثابت كل شهر",
};
/** كلمات تعني دخل في اسم السطر */
const INCOME_WORDS = /راتب|حوال[ةه]\s*وارد|وارد[ةه]|إيداع|ايداع|مكافأ|مكافا|دخل|salary|income|deposit/i;
const KIND_ART: Record<LineKind, string> = { income: "🌊", fixed: "⚓", variable: "🐚" };

interface QattaSuggestion {
  eventId: string;
  name: string;
  amount: number;
}

export function MonthBoard({ ctx, lastKnown, choosing, setChoosing, closing, setClosing }: { ctx: PlanCtx; lastKnown: string; /** ورقة الإضافة وورقة الإقفال تفتحان من زر + ومن بطاقة القمر أيضًا */ choosing: boolean; setChoosing: (v: boolean) => void; closing: boolean; setClosing: (v: boolean) => void }) {
  const { plan, monthKey: key, money } = ctx;
  const closed = isClosed(plan, key);
  const t = monthTotals(plan, key);
  // «كم أقدر أصرف لين الراتب»: للشهر الحالي فقط
  const pay = key === monthKeyOf() ? untilPayday(plan, key) : null;
  const now=new Date();
  const day=now.getDate(),days=new Date(now.getFullYear(),now.getMonth()+1,0).getDate();
  const current=key===String(now.getFullYear())+"-"+String(now.getMonth()+1).padStart(2,"0");
  const forecast=t.variable.actual*days/day;
  const alerts=spendingAlerts(plan.lines,key,plan.household.id);
  const tips=savingTips(plan.lines,key,plan.household.id);
  const dueSoon=current?upcomingFixed(plan.lines,key,day):[];
  const priorKey=prevMonthKey(key);
  const prior=plan.months.some(m=>m.key===priorKey)||plan.lines.some(l=>l.monthKey===priorKey)||plan.hidden.some(l=>l.monthKey===priorKey)?monthTotals(plan,priorKey):null;
  const diff=prior?Math.round((t.spent-prior.spent)*100)/100:0;
  const lines = plan.lines.filter((l) => l.monthKey === key);
  const [editing, setEditing] = useState<{ line: MoneyLine; isNew: boolean; deleting?: boolean } | null>(null);
  const [paying, setPayingLine] = useState<MoneyLine | null>(null);
  const [viewing, setViewing] = useState<MoneyLine | null>(null);
  const [fixing, setFixing] = useState<MoneyLine | null>(null);
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const readSms = (text: string) => {
    const sms = parseBankSms(text);
    if (sms.amount == null) return false;
    setPrefill({ amount: sms.amount, note: smsNote(sms), date: sms.date, direction: sms.direction, sms, n: Date.now() });
    return true;
  };
  const setPaying = (l: MoneyLine | null) => setPayingLine(l);
  const [pasting, setPasting] = useState<string | null>(null);
  const [saving, setSaving] = useState<"emergency" | "investment" | null>(null);
  const [qatta, setQatta] = useState<QattaSuggestion[]>([]);

  const canEditLine = (l: MoneyLine) => ctx.canEdit && !closed && (ctx.manager || l.ownerId === ctx.meId);
  const envelopes = lines.filter((l) => l.kind === "variable" && canEditLine(l));
  const hasEarlier = plan.lines.some((l) => l.monthKey < key && l.recurring);
  const capsToCopy = useMemo(() => missingCaps(plan, key), [plan, key]);
  const needsStart = lines.length === 0 && hasEarlier && !closed;

  // الدخل والمصاريف المتكررة تنضاف تلقائي أول ما تفتح شهر جديد، بدون زر
  const started = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!needsStart || !ctx.canEdit || !ctx.fresh || started.current.has(key)) return;
    started.current.add(key);
    const s = startMonth(plan, key);
    void (async () => {
      const exists = plan.months.some((m) => m.key === key);
      if (exists || (await ctx.saveMonth(s.month))) await ctx.saveLines(s.lines);
    })();
  }, [needsStart, ctx, key, plan]);

  // حصتي من القطة الشهرية لهذا الشهر: تُقترح كمصروف ثابت
  const monthlyEvents = useMemo(() => ctx.events.filter((e) => e.type === "monthly"), [ctx.events]);
  useEffect(() => {
    let alive = true;
    (async () => {
      const out: QattaSuggestion[] = [];
      for (const e of monthlyEvents) {
        try {
          const b = await ctx.storage.getBundle(e.id);
          if (!b) continue;
          const view = monthView(b, key);
          const me = view.participants.find((p) => p.profileId === ctx.profile.id);
          if (!me) continue;
          const s = participantSummary(view, me.id);
          const amount = Math.max(s?.plannedShare ?? 0, s?.actualShare ?? 0);
          if (amount > 0) out.push({ eventId: e.id, name: e.name, amount: Math.round(amount * 100) / 100 });
        } catch {
          // حدث لا نقدر نقرأه: نتجاهله بهدوء
        }
      }
      if (alive) setQatta(out);
    })();
    return () => {
      alive = false;
    };
  }, [monthlyEvents, key, ctx.storage, ctx.profile.id]);
  // حصص المشتركة تُقترح للشهر الحالي والجاي بس، ونقدر نتجاهلها على هذا الجهاز
  const [skipped, setSkipped] = useState<string[]>(() => { try { return JSON.parse(window.localStorage.getItem("hisba-share-skip") ?? "[]"); } catch { return []; } });
  const skip = (id: string) => { const next = [...skipped, id]; setSkipped(next); try { window.localStorage.setItem("hisba-share-skip", JSON.stringify(next.slice(-60))); } catch { /* */ } };
  const thisMonth = String(now.getFullYear()) + "-" + String(now.getMonth() + 1).padStart(2, "0");
  const qattaToAdd = key < thisMonth ? [] : qatta.filter((q) => !lines.some((l) => l.seriesId === q.eventId) && !skipped.includes(`${q.eventId}:${key}`));

  // مبلغ اللوحة: المصروف المتغير صُرف فعلًا، والثابت والدخل مبلغهما المخطط
  const addLine = (kind: LineKind, amount: number | null = null, title = "") => {
    // الدخل الجديد من البطاقة غالبًا حوالة أو دخل إضافي لهذا الشهر، والراتب يتعرّف من اسمه
    const line = newLine(plan, ctx.meId, { kind, monthKey: key, title, planned: kind === "variable" ? 0 : amount ?? 0, recurring: kind === "fixed" });
    // الدخل الجديد يبدأ «وصلني»، وتقدر تطفيه لو لسا متوقع
    setEditing({ isNew: true, line: kind === "income" ? { ...line, actual: line.planned } : line });
  };

  return (
    <div className="space-y-4">
      {needsStart && !ctx.canEdit && (
        <Card className="overflow-hidden">
          <div className="flex items-center gap-4 p-4">
            <Mascot mood="think" size={88} className="shrink-0" />
            <div className="min-w-0">
              <p className="font-display text-lg font-bold text-teal-900">{formatMonth(key)} لسا ما بدأ</p>
              <p className="text-xs text-ink-500">ننسخ لك الدخل والمصاريف المتكررة من {formatMonth(lastKnown < key ? lastKnown : key)}، والمبالغ الفعلية تبدأ فاضية.</p>
            </div>
          </div>
          {ctx.canEdit && (
            <div className="px-4 pb-4">
              <Button
                className="w-full"
                onClick={async () => {
                  const s = startMonth(plan, key);
                  if (await ctx.saveMonth(s.month)) await ctx.saveLines(s.lines, `بدأ ${formatMonth(key)}`);
                }}
              >
                ابدأ الشهر
              </Button>
            </div>
          )}
        </Card>
      )}

      {!needsStart && lines.length === 0 && t.prevCarry === 0 && (
        <Card>
          <EmptyState art={<Mascot mood="hello" size={140} className="mx-auto" />} title="شهر فاضي">
            اضغط + تحت وسجّل دخل أو مصروف. الثابت والراتب يتكررون الشهور الجاية لحالهم.
          </EmptyState>
        </Card>
      )}

      {qattaToAdd.length > 0 && ctx.canEdit && !closed && (
        <Card className="space-y-2 p-4">
          <p className="text-xs font-semibold text-teal-700">من المصاريف المشتركة · تنضاف لمصاريف {formatMonth(key)}</p>
          {qattaToAdd.map((q) => (
            <div key={q.eventId} className="flex items-center justify-between gap-3">
              <p className="min-w-0 text-sm">
                حصتك في «{q.name}» هذا الشهر <b className="num">{money(q.amount)}</b>
              </p>
              <span className="flex shrink-0 items-center gap-1">
              <button type="button" onClick={() => skip(`${q.eventId}:${key}`)} className="press min-h-11 px-2 text-xs text-ink-500">تجاهل</button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  ctx.saveLines(
                    [{ ...newLine(plan, ctx.meId, { kind: "variable", monthKey: key, title: `حصتي في ${q.name}`, planned: q.amount, recurring: false, note: SHARED_SHARE_NOTE }), seriesId: q.eventId }],
                    `أُضيفت لمصاريف ${formatMonth(key)}`,
                  )
                }
              >
                أضفها
              </Button>
              </span>
            </div>
          ))}
        </Card>
      )}

      {capsToCopy.length > 0 && ctx.canEdit && !closed && (
        <Card className="space-y-2 p-4">
          <p className="text-sm font-semibold text-ink-900">سقوف الشهر الماضي ما انتقلت لـ{formatMonth(key)}</p>
          <p className="text-xs text-ink-500"><bdi>{capsToCopy.map((l) => l.title).join("، ")}</bdi></p>
          <Button size="sm" variant="secondary" onClick={() => void ctx.saveLines(capsToCopy.map((l) => copyLineTo(plan, l, key)), "انتقلت السقوف")}>انقلها بنفس السقف</Button>
        </Card>
      )}

      {pay && !needsStart && lines.length > 0 && (
        <section aria-label="كم أقدر أصرف لين الراتب" className="payday-card">
          <p className="text-xs font-semibold text-ink-700">{pay.payday ? "تقدر تصرف لين الراتب" : "تقدر تصرف لين آخر الشهر"}</p>
          <p className={cx("num font-display text-3xl font-bold", pay.spendable < 0 ? "text-over-600" : "text-ink-900")}>{money(pay.spendable)}</p>
          <p className="text-sm text-ink-700">
            {pay.spendable > 0
              ? <>يعني <b className="num text-ink-900">{money(pay.daily)}</b> باليوم لمدة <b className="num">{pay.days}</b> يوم</>
              : "ما يكفي الموجود للثابت والادخار الباقي هذا الشهر"}
          </p>
          <p className="mt-1 text-xs text-ink-500">الموجود والدخل اللي باقي يوصل، بعد الثابت اللي ما اندفع والادخار. سقوف المصاريف داخلة فيه.</p>
          <PurchaseSim spendable={pay.spendable} days={pay.days} money={money} />
        </section>
      )}

      {/* مصاريف الشهر بسقوفها فوق، ثم الدخل، والثابت آخر شي */}
      {(["variable", "income"] as const).map((kind) => (
        <Fragment key={kind}>
        {/* الالتزامات القريبة تحت كور المصاريف مباشرة */}
        {kind === "income" && (
        <>{!needsStart&&dueSoon.length>0&&<section aria-label="التزامات قريبة" className="rounded-2xl border border-saffron-500/40 bg-saffron-100/70 p-3 text-sm">
        <p className="mb-1 font-bold text-saffron-800">التزامات واشتراكات قريبة · {dueSoon.length}</p>
        {dueSoon.slice(0,5).map(d=>{const line=plan.lines.find(l=>l.id===d.id);return <div key={d.id} className="flex items-center justify-between gap-2 border-t border-saffron-500/20 py-1.5">
          <span className="min-w-0"><bdi className="font-semibold">{d.title}</bdi> <span className={d.late?"text-over-600":"text-ink-500"}>· {d.late?"متأخر، يوم "+d.day:d.day===day?"اليوم":"يوم "+d.day}</span></span>
          <span className="flex shrink-0 items-center gap-2"><span className="num">{money(d.amount)}</span>{line&&canEditLine(line)&&<button type="button" className="min-h-11 rounded-full bg-surface px-3 text-xs font-semibold text-teal-800" onClick={()=>setPaying(line)}>تم الدفع</button>}</span>
        </div>})}
      </section>}</>
        )}
        <KindCard
          key={kind}
          ctx={ctx}
          kind={kind}
          lines={kind === "income" ? lines.filter((l) => l.kind === "income") : [...lines.filter((l) => l.kind === "variable"), ...lines.filter((l) => l.kind === "fixed")]}
          hidden={(() => { const hs = plan.hidden.filter((h) => h.monthKey === key && (kind === "income" ? h.kind === "income" : h.kind !== "income")); return hs.length ? { planned: hs.reduce((a, h) => a + h.planned, 0), actual: hs.reduce((a, h) => a + h.actual, 0) } : null; })()}
          canAdd={ctx.canEdit && !closed}
          canEditLine={canEditLine}
          onAdd={() => addLine(kind)}
          onOpen={(l) => setEditing({ line: l, isNew: false })}
          onPay={(l) => setPaying(l)}
          onView={(l) => (l.kind === "fixed" && canEditLine(l) ? setFixing(l) : setViewing(l))}
          onDelete={(l) => setEditing({ line: l, isNew: false, deleting: true })}
        />
        </Fragment>
      ))}

      {!needsStart&&alerts.length>0&&<details className="rounded-2xl bg-surface p-4 text-sm">
        <summary className="cursor-pointer font-bold">مصروفات أعلى من المعتاد · {alerts.length}</summary>
        <p className="my-2">مصروفات غير خاصة زادت 50٪ على الأقل عن وسيط الأشهر الثلاثة السابقة لنفس الاسم والنوع. قد تكون الزيادة مقصودة.</p>
        {alerts.map((a,i)=><p key={i} className="border-t py-2 break-words"><bdi>{a.title}</bdi> · {money(a.current)} مقارنةً بـ {money(a.typical)} · زيادة {money(a.increase)}</p>)}
      </details>}
      {!needsStart&&tips.count>0&&<details className="rounded-2xl bg-surface p-4 text-sm" aria-label="فرص التوفير">
        <summary className="cursor-pointer font-bold">فرص التوفير · {tips.count}</summary>
        <p className="my-2 text-xs text-ink-500">من أرقامكم فقط، والأسطر الخاصة لا تدخل.</p>
        {tips.recurring.length>0&&<div className="border-t py-2"><p className="font-semibold">{"الالتزامات المتكررة تكلّف "+money(tips.recurringYearly)+" في السنة"}</p>
          <p className="text-xs text-ink-500">راجع الاشتراكات التي لا تستخدمها. الأكبر:</p>
          {tips.recurring.slice(0,3).map((r,i)=><p key={i} className="break-words text-xs"><bdi>{r.title}</bdi> · {money(r.monthly)} {"شهريًا"} · {money(r.yearly)} {"سنويًا"}</p>)}</div>}
        {tips.overCap.map((o,i)=><p key={i} className="border-t py-2 break-words"><bdi className="font-semibold">{o.title}</bdi>{` تجاوز سقفه في ${o.months} من آخر 3 أشهر بمجموع `}{money(o.excess)}{". اجعل السقف واقعيًا أو حدّد سببًا للتقليل."}</p>)}
        {tips.trim&&<p className="border-t py-2 break-words">{"أكبر مصروف متغيّر هذا الشهر "}<bdi className="font-semibold">{tips.trim.title}</bdi>{" · خفضه 10٪ يوفّر "}{money(tips.trim.yearly)}{" في السنة."}</p>}
      </details>}
      {!needsStart&&lines.length>0&&<details className="rounded-2xl bg-surface p-4 text-sm">
       <summary className="cursor-pointer font-bold">{t.plannedRemaining<0?"عجز في الخطة · "+money(-t.plannedRemaining):"مراجعة الخطة ومقارنة المصروف"}</summary>
       <div className="mt-3 space-y-2">
       {current&&t.variable.planned>0&&<div className="rounded-xl border p-3">
       <p>المصروف المتغيّر · {money(t.variable.actual)} من {money(t.variable.planned)}</p>
       {t.variable.actual>t.variable.planned?<strong>تجاوزت السقف بمقدار {money(t.variable.actual-t.variable.planned)}</strong>:<p>متاح يوميًا من اليوم حتى نهاية الشهر · {money((t.variable.planned-t.variable.actual)/(days-day+1))}</p>}
       {day>=3&&t.variable.actual>0&&<p>تقدير نهاية الشهر إذا استمر متوسط الصرف المتغيّر · {money(forecast)} {forecast>t.variable.planned?" · تجاوز متوقع "+money(forecast-t.variable.planned):""}</p>}
       </div>}
       <p>المتبقي المخطط بعد المصروفات والادخار · {money(t.plannedRemaining)}</p>
       <p>المصروف المسجل حتى الآن · {money(t.spent)}</p>
       {prior?<><p>مصروف {formatMonth(priorKey)} · {money(prior.spent)}</p>
       <p>{diff===0?"المصروف متساوٍ":(diff>0?"زيادة ":"انخفاض ")+money(Math.abs(diff))}</p>
       <small>المقارنة بين المبالغ المسجلة، وقد يكون أحد الشهرين غير مكتمل.</small>
       <button onClick={()=>ctx.setMonthKey(priorKey)} className="block min-h-9 font-bold text-teal-700">عرض الشهر السابق</button></>:<p>لا توجد بيانات للشهر السابق.</p>}
       </div></details>}
      <SavingCard ctx={ctx} closed={closed} onSave={setSaving} />

      <WaveRule className="mx-auto block h-4 w-40 opacity-60" />

      {closed ? (
        <ClosedCard ctx={ctx} />
      ) : (
        ctx.manager && (
          <Card className="p-4">
            <p className="font-display text-lg font-bold text-teal-900">إقفال {formatMonth(key)}</p>
            <p className="mt-1 text-xs text-ink-500">
              {t.remaining >= 0 ? (
                <>
                  يبقى <b className="num text-save-600">{money(t.remaining)}</b>. نقترح تحويله للخزينة، وتقدر ترحّل جزءاً منه للشهر الجاي.
                </>
              ) : (
                <>
                  فيه عجز <b className="num text-over-600">{money(-t.remaining)}</b>. تسدّه من الخزينة أو يترحّل على الشهر الجاي.
                </>
              )}
            </p>
            <Button className="mt-3 w-full" variant="secondary" onClick={() => setClosing(true)}>
              أقفل الشهر
            </Button>
          </Card>
        )
      )}

      <Sheet open={choosing} onClose={() => { setChoosing(false); setPrefill(null); }} title={`إضافة دخل أو مصروف · ${formatMonth(key)}`}>
        {!ctx.canEdit || closed ? <p className="text-sm text-ink-700">{closed ? "هذا الشهر مقفل. افتحه من أسفل الصفحة أو انتقل للشهر الجاي لإضافة سطر." : "صلاحيتك هنا مشاهدة فقط."}</p> : choosing && (
          <AddForm
            key={key + (prefill ? "p" + prefill.n : "")}
            ctx={ctx}
            lines={[...lines.filter((l) => l.kind === "variable" && canEditLine(l)), ...lines.filter((l) => l.kind === "fixed" && canEditLine(l))]}
            prefill={prefill}
            onPaste={() => void clipboardText().then((text) => { if (readSms(text)) return; setChoosing(false); setPrefill(null); setPasting(text); })}
            onDone={() => { setChoosing(false); setPrefill(null); }}
          />
        )}
      </Sheet>
      <Sheet open={!!fixing} onClose={() => setFixing(null)} title={fixing?.title ?? ""}>
        {fixing && <FixedSheet key={fixing.id} ctx={ctx} line={lines.find((l) => l.id === fixing.id) ?? fixing} onDone={() => setFixing(null)} onEdit={() => { const l = fixing; setFixing(null); setEditing({ line: l, isNew: false }); }} />}
      </Sheet>
      <Sheet open={!!viewing} onClose={() => setViewing(null)} title={viewing?.title ?? ""}>
        {viewing && <LineDetail key={viewing.id} ctx={ctx} line={lines.find((l) => l.id === viewing.id) ?? viewing} canEdit={canEditLine(viewing)} onEdit={() => { const l = viewing; setViewing(null); setEditing({ line: l, isNew: false }); }} />}
      </Sheet>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.isNew ? `إضافة: ${editing.line.kind === "variable" ? "سقف جديد" : LINE_KIND_LABELS[editing.line.kind]}` : editing?.deleting ? "حذف" : `تعديل: ${editing?.line.title ?? ""}`}>
        {editing && <LineForm key={editing.line.id} ctx={ctx} line={editing.line} isNew={editing.isNew} deleting={editing.deleting} onDone={() => setEditing(null)} />}
      </Sheet>
      <Sheet open={!!paying} onClose={() => setPaying(null)} title={paying?.kind === "income" ? "وصل الدخل" : paying?.kind === "variable" ? "سجّل صرف" : "سجّل الدفع"}>
        {paying && <PayForm key={paying.id} ctx={ctx} line={paying} onDone={() => setPaying(null)} />}
      </Sheet>
      <Sheet open={pasting != null} onClose={() => setPasting(null)} title="رسالة البنك">
        {pasting != null && <BankPaste text={pasting} onUse={(text) => { if (readSms(text)) { setPasting(null); setChoosing(true); return true; } return false; }} />}
      </Sheet>
      <Sheet open={!!saving} onClose={() => setSaving(null)} title={saving === "emergency" ? "دفعة الطوارئ" : "دفعة الاستثمار"}>
        {saving && <SavingForm ctx={ctx} kind={saving} onDone={() => setSaving(null)} />}
      </Sheet>
      <Sheet open={closing} onClose={() => setClosing(false)} title={`إقفال ${formatMonth(key)}`}>
        {closing && <CloseForm ctx={ctx} onDone={() => setClosing(false)} />}
      </Sheet>
    </div>
  );
}

// ------------------------------------------------------------

function KindCard({
  ctx,
  kind,
  lines,
  hidden,
  canAdd,
  canEditLine,
  onAdd,
  onOpen,
  onPay,
  onView,
  onDelete,
}: {
  ctx: PlanCtx;
  onView: (l: MoneyLine) => void;
  onDelete: (l: MoneyLine) => void;
  kind: LineKind;
  lines: MoneyLine[];
  hidden: { planned: number; actual: number } | null;
  canAdd: boolean;
  canEditLine: (l: MoneyLine) => boolean;
  onAdd: () => void;
  onOpen: (l: MoneyLine) => void;
  onPay: (l: MoneyLine) => void;
}) {
  const { money } = ctx;
  if (lines.length === 0 && !hidden && !canAdd) return null;
  const planned = lines.reduce((a, l) => a + l.planned, 0) + (hidden?.planned ?? 0);
  const actual = lines.reduce((a, l) => a + (l.actual ?? 0), 0) + (hidden?.actual ?? 0);
  const family = ctx.plan.members.length > 1;
  const over = kind !== "income" && actual > planned && planned > 0;
  void canAdd; void onAdd;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <IconChip e={KIND_ART[kind]} size={18} className="sm shrink-0" />
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold leading-tight text-teal-900">{kind === "variable" ? "المصاريف" : LINE_KIND_LABELS[kind]}</h3>
            <p className="text-xs text-ink-500">{KIND_HINTS[kind]}</p>
          </div>
        </div>
        <div className="shrink-0 whitespace-nowrap text-left">
          <p className="text-2xs text-ink-500">{kind === "income" ? "وصل" : kind === "fixed" ? "دفعت" : "صرفت"}</p>
          <p className={cx("num text-base font-bold", over ? "text-over-600" : "text-ink-900")}>{money(actual)}</p>
          <p className="text-xs text-ink-500">
            {kind === "income" ? "من المتوقع" : "من"} <span className="num">{money(planned)}</span>
          </p>
        </div>
      </div>
      {kind === "variable" && lines.length > 0 && (
        <ul className="envelopes is-globes">
          {lines.map((l, i) => (
            <Fragment key={l.id}>
              <Envelope line={l} at={i} open={false} money={money} amount={(v) => formatAmount(v, ctx.cur)} onPick={() => onView(l)} />
            </Fragment>
          ))}
        </ul>
      )}
      <ul className={cx("divide-y divide-teal-900/[0.06]", kind !== "variable" && "mt-3")}>
        {(kind === "variable" ? [] : lines).map((l) => {
          const editable = canEditLine(l);
          return (
            <li key={l.id} className="flex items-center gap-3 px-4 py-3">
              <button type="button" className="min-w-0 flex-1 text-start" onClick={() => editable && onOpen(l)} disabled={!editable}>
                <p className="truncate text-sm font-semibold text-ink-900">
                  {l.isPrivate && <span title="خاص" aria-label="خاص"><Icon name="lock" size={13} /> </span>}
                  {l.title}
                </p>
                <p className="text-xs text-ink-500">
                  {[family ? ctx.nameOf(l.ownerId) : null, l.day ? `يوم ${l.day}` : null, l.recurring ? "يتكرر" : null, l.note].filter(Boolean).join(" · ")}
                </p>
              </button>
              <div className="shrink-0 text-left">
                {l.actual != null ? (
                  <>
                    <p className="num text-sm font-bold text-ink-900">{money(l.actual)}</p>
                    {l.actual !== l.planned && <p className="text-2xs text-ink-500">المخطط <span className="num">{money(l.planned)}</span></p>}
                  </>
                ) : (
                  <p className="num text-sm text-ink-500">{money(l.planned)}</p>
                )}
                {editable && l.actual == null && (
                  <button type="button" onClick={() => onPay(l)} className="press ms-auto mt-1 block min-h-8 rounded-full border border-sand-200 bg-surface px-3 text-xs font-semibold text-teal-800">
                    {l.kind === "income" ? "+ سجّل الوصول" : "+ سجّل الدفع"}
                  </button>
                )}
              </div>
              {editable && <DeleteIcon name={l.title} onClick={() => onDelete(l)} className="-me-3 -ms-2" />}
            </li>
          );
        })}
        {hidden && (hidden.planned > 0 || hidden.actual > 0) && (
          <li className="flex items-center justify-between px-4 py-3 text-sm text-ink-500">
            <span><Icon name="lock" size={13} /> أسطر خاصة لأفراد آخرين</span>
            <span className="num">{money(hidden.actual || hidden.planned)}</span>
          </li>
        )}
      </ul>
    </Card>
  );
}

// ------------------------------------------------------------

function LineForm({ ctx, line, isNew, deleting = false, onDone }: { ctx: PlanCtx; line: MoneyLine; isNew: boolean; deleting?: boolean; onDone: () => void }) {
  const { plan } = ctx;
  const [d, setD] = useState<MoneyLine>(line);
  const [scope, setScope] = useState<"this" | "future">("future");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const copies = isNew ? [] : futureCopies(plan, line);
  const mine = d.ownerId === ctx.meId;
  const set = (patch: Partial<MoneyLine>) => setD((x) => ({ ...x, ...patch }));
  // اسم يوحي بدخل (راتب، حوالة واردة…) يحوّل النوع لدخل، ما لم يختر المستخدم النوع بنفسه
  const [kindPicked, setKindPicked] = useState(false);
  const setTitle = (title: string) => {
    if (!isNew) return set({ title });
    const income = d.kind === "income" || (!kindPicked && INCOME_WORDS.test(title));
    // الراتب يتكرر كل شهر، والحوالة والدخل الإضافي لهذا الشهر بس
    set(income ? { title, kind: "income", recurring: /راتب|salary/i.test(title) } : { title });
  };
  const changedPlan = d.planned !== line.planned || d.title !== line.title || d.day !== line.day;

  const scopePick = (
    <Segmented
      value={scope}
      onChange={setScope}
      options={[
        { value: "this", label: "هذا الشهر بس" },
        { value: "future", label: copies.length ? `هذا الشهر واللي بعده (${copies.length + 1})` : "هذا الشهر واللي بعده" },
      ]}
    />
  );

  const save = async () => {
    const title = d.title.trim();
    if (!title) return ctx.notify("اكتب اسم السطر");
    const next: MoneyLine = { ...d, title, isPrivate: mine ? d.isPrivate : false, updatedAt: new Date().toISOString() };
    const extra =
      copies.length && scope === "future" && changedPlan
        ? copies.map((c) => ({ ...c, title, planned: next.planned, day: next.day, isPrivate: next.isPrivate, ownerId: next.ownerId, updatedAt: next.updatedAt }))
        : [];
    if (!(await ctx.saveLines([next, ...extra], isNew ? "أُضيف" : "حُفظ"))) return;
    if (isNew) buddyReact("saved", next.kind === "income" ? "انحفظ الدخل في مصروف البيت" : "انحفظ في مصروف البيت");
    // المبلغ الافتراضي للشهور الجاية: «هذا الشهر فقط» يخليه على حاله، «وما بعده» يغيّره
    if (!isNew && ctx.manager && line.recurring && next.planned !== line.planned) {
      const series = line.seriesId ?? line.id;
      const defaults = { ...(plan.household.settings.lineDefaults ?? {}) };
      if (scope === "future" || !next.recurring) delete defaults[series];
      else if (defaults[series] == null) defaults[series] = line.planned;
      await ctx.saveHousehold({ ...plan.household, settings: { ...plan.household.settings, lineDefaults: defaults } });
    }
    onDone();
  };

  const remove = async () => {
    const ids = [line.id, ...(scope === "future" ? copies.map((c) => c.id) : [])];
    if (!(await ctx.removeLines(ids, "حُذف"))) return;
    const series = line.seriesId ?? line.id;
    if (ctx.manager && scope === "future" && plan.household.settings.lineDefaults?.[series] != null) {
      const defaults = { ...plan.household.settings.lineDefaults };
      delete defaults[series];
      await ctx.saveHousehold({ ...plan.household, settings: { ...plan.household.settings, lineDefaults: defaults } });
    }
    onDone();
  };
  // حذف من سطر القائمة مباشرة: السؤال فقط، بلا نموذج التعديل
  if (deleting)
    return (
      <div className="space-y-4">
        <p className="text-sm text-ink-700">{`حذف «${line.title}»؟`}</p>
        {copies.length > 0 && <Field label="الحذف يشمل" group>{scopePick}</Field>}
        <div className="flex gap-2">
          <Button variant="danger" className="flex-1" onClick={remove}>تأكيد الحذف</Button>
          <Button variant="secondary" onClick={onDone}>إلغاء</Button>
        </div>
      </div>
    );
  const recurringEdit = !isNew && line.recurring && d.recurring && d.planned !== line.planned;

  // نموذج بسيط: الاسم والمبلغ وحالته. الباقي تحت «خيارات أكثر»
  const income = d.kind === "income";
  const fixed = d.kind === "fixed";
  const done = d.actual != null;
  const setDone = (on: boolean) => set({ actual: on ? (fixed && line.actual != null ? line.actual : d.planned) : null });
  return (
    <div className="space-y-4">
      <Field label="الاسم">
        <TextInput autoFocus={isNew && canAutoFocus()} value={d.title} onChange={(e) => setTitle(e.target.value)} placeholder={income ? "مثل: الراتب، حوالة من أخوي" : fixed ? "مثل: الإيجار" : "مثل: الملابس"} />
      </Field>
      <Field label={income ? "المبلغ" : fixed ? "المبلغ الشهري" : "السقف الشهري (اختياري)"}>
        <AmountInput value={d.planned} onCommit={(v) => set(income && done ? { planned: v ?? 0, actual: v ?? 0 } : { planned: v ?? 0 })} ariaLabel="المبلغ" className="h-12 text-lg" />
      </Field>
      {income && (
        <div className="space-y-2 rounded-2xl bg-sand-100/70 p-3">
          <Toggle checked={done} onChange={setDone} label="وصلني" hint={done ? "ينحسب في دخل الشهر" : "ينحسب متوقع لين يوصل"} />
          <Toggle checked={d.recurring} onChange={(recurring) => set({ recurring })} label="يتكرر كل شهر" hint="مثل الراتب. الحوالة لهذا الشهر بس" />
        </div>
      )}
      {fixed && (
        <div className="space-y-2 rounded-2xl bg-sand-100/70 p-3">
          <Toggle checked={done} onChange={setDone} label={`دفعته في ${formatMonth(d.monthKey)}`} />
          {done && (
            <Field label="المدفوع" hint={d.actual !== d.planned ? `المبلغ الشهري ${ctx.money(d.planned)}` : undefined}>
              <AmountInput value={d.actual} onCommit={(v) => set({ actual: v ?? 0 })} ariaLabel="المدفوع" />
            </Field>
          )}
        </div>
      )}
      {!income && !fixed && !isNew && (
        <p className="text-xs text-ink-500">{`صرفت منه ${ctx.money(d.actual ?? 0)}. الصرف تعدّله من تفاصيل الكرة.`}</p>
      )}
      <details className="rounded-2xl bg-sand-100/70 p-3">
        <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-ink-700">خيارات أكثر</summary>
        <div className="space-y-3 pt-2">
          {!isNew && !income && (
            <Field label="مكانه">
              <Segmented value={d.kind} onChange={(kind) => { setKindPicked(true); set({ kind, recurring: kind === "fixed" }); }} options={[{ value: "variable", label: "مصاريف الشهر" }, { value: "fixed", label: "ثابت" }]} />
            </Field>
          )}
          <div className="grid grid-cols-2 gap-2">
            {ctx.manager && plan.members.length > 1 ? (
              <Field label={income ? "دخل مين؟" : "مين يدفعه؟"}>
                <Select value={d.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>
                  {plan.members.map((m) => (
                    <option key={m.id} value={m.id}>{m.displayName}</option>
                  ))}
                </Select>
              </Field>
            ) : <span />}
            <Field label="يوم الشهر" hint="اختياري">
              <AmountInput value={d.day} onCommit={(v) => set({ day: v == null ? null : Math.min(31, Math.max(1, Math.round(v))) })} nullable ariaLabel="يوم الشهر" />
            </Field>
          </div>
          {fixed && <Toggle checked={d.recurring} onChange={(recurring) => set({ recurring })} label="يتكرر كل شهر" hint="ينضاف تلقائي كل شهر جديد" />}
          {mine && plan.members.length > 1 && (
            <Toggle checked={d.isPrivate} onChange={(isPrivate) => set({ isPrivate })} label="خاص فيني" hint="يدخل مبلغه في مجموع البيت بدون اسم أو تفاصيل" />
          )}
          <Field label="ملاحظة" hint="اختياري">
            <TextInput value={d.note ?? ""} onChange={(e) => set({ note: e.target.value || null })} />
          </Field>
        </div>
      </details>
      {((copies.length > 0 && (changedPlan || confirmDelete)) || (ctx.manager && recurringEdit)) && (
        <Field label={confirmDelete ? "الحذف يشمل" : "المبلغ الجديد يشمل"} group>
          {scopePick}
        </Field>
      )}
      <Button size="lg" className="w-full" onClick={save}>
        {isNew ? "إضافة" : "حفظ"}
      </Button>
      {!isNew &&
        (confirmDelete ? (
          <div className="flex gap-2">
            <Button variant="danger" className="flex-1" onClick={remove}>
              تأكيد الحذف
            </Button>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              تراجع
            </Button>
          </div>
        ) : (
          <button type="button" className="press min-h-11 w-full rounded-2xl border border-over-600/30 text-center text-sm font-semibold text-over-600" onClick={() => setConfirmDelete(true)}>
            {income ? "حذف الدخل" : "حذف البند"}
          </button>
        ))}
    </div>
  );
}


// ------------------------------------------------------------

/** «وصل» و«تم الدفع»: المبلغ نفسه جاهز ويتعدّل */
function PayForm({ ctx, line, onDone }: { ctx: PlanCtx; line: MoneyLine; onDone: () => void }) {
  const [amount, setAmount] = useState<number | null>(line.actual ?? line.planned);
  const stamp = new Date().toISOString();
  return (
    <div className="space-y-4">
      <p className="font-semibold">{line.title}</p>
      <Field label={line.kind === "income" ? "المبلغ اللي وصل" : "المبلغ المدفوع"} hint={amount !== line.planned ? `المخطط ${ctx.money(line.planned)}` : "نفس المخطط. عدّله إذا اختلف."}>
        <AmountInput value={amount} onCommit={setAmount} nullable ariaLabel="المبلغ" className="h-12 text-lg" />
      </Field>
      <Button
        size="lg"
        className="w-full"
        disabled={amount == null || amount < 0}
        onClick={async () => {
          if (await ctx.saveLines([{ ...line, actual: amount, updatedAt: stamp }], line.kind === "income" ? "سُجّل الوصول" : "سُجّل الدفع")) onDone();
        }}
      >
        {line.kind === "income" ? "حفظ الوصول" : "حفظ الدفع"}
      </Button>
    </div>
  );
}

// ------------------------------------------------------------

interface Prefill {
  amount: number | null;
  note: string;
  date?: string | null;
  direction?: "in" | "out" | null;
  sms?: BankSms;
  n?: number;
}

const formatDay = (d: string) => new Date(d + "T12:00:00").toLocaleDateString(dateLocale(), { day: "numeric", month: "long" });

/** لصق رسالة البنك يدويًا إذا ما قدرنا نقرأ الحافظة */
function BankPaste({ text: start, onUse }: { text: string; onUse: (text: string) => boolean }) {
  const [text, setText] = useState(start);
  const [failed, setFailed] = useState(false);
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-700">الصق رسالة البنك هنا، ونطلع منها المبلغ ومن مين أو لمين والتاريخ، ومصروف ولا دخل.</p>
      <textarea value={text} onChange={(e) => { setText(e.target.value); setFailed(false); }} rows={6} aria-label="رسالة البنك" placeholder="مثال: حوالة واردة من أحمد بمبلغ 5000 ريال" className="w-full rounded-xl border border-sand-200 bg-sand-50 p-3 text-sm outline-none focus:border-teal-600 focus:bg-surface" />
      {failed && <p className="text-sm font-semibold text-over-600">ما لقيت مبلغ في الرسالة. تأكد إنك نسختها كاملة.</p>}
      <Button className="w-full" disabled={!text.trim()} onClick={() => { if (!onUse(text)) setFailed(true); }}>اقرأ الرسالة</Button>
    </div>
  );
}

/** زر +: صفحة وحدة للإضافة. المبلغ والوصف، والكرة تنختار لحالها من الوصف، ثم زر أحمر للمصروف أو أخضر للدخل */
function AddForm({ ctx, lines, prefill, onPaste, onDone }: { ctx: PlanCtx; lines: MoneyLine[]; prefill: Prefill | null; onPaste: () => void; onDone: () => void }) {
  const { plan, monthKey: key, money } = ctx;
  const today = localDay();
  const thisMonth = today.slice(0, 7);
  const last = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0).getDate();
  const smsCur = prefill?.sms?.currency && prefill.sms.currency !== ctx.cur ? prefill.sms.currency : null;
  // رسالة بعملة ثانية: المبلغ الأصلي يتحول لعملة البيت بسعر اليوم، والسعر قابل للتعديل
  const fx = useRate(smsCur ?? ctx.cur, ctx.cur);
  const [rateText, setRateText] = useState("");
  const rate = smsCur ? (rateText ? Number(rateText.replace(",", ".")) || null : fx.rate) : 1;
  const foreignAmount = smsCur ? prefill?.amount ?? null : null;
  const converted = foreignAmount != null && rate ? Math.round(foreignAmount * rate * 100) / 100 : null;
  const [typedSet, setTyped] = useState<string | null>(smsCur ? null : prefill?.amount != null ? String(prefill.amount) : "");
  const typed = typedSet ?? (converted != null ? String(converted) : "");
  const [note, setNote] = useState(prefill?.note ?? "");
  const camera = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<string | null>(null);
  // صورة الفاتورة: نقرأ المبلغ والمتجر والتاريخ على الجهاز (أو خادم حسبة للمسجّل) ونعبّي الخانات
  const scan = async (f: File) => {
    setReading("جارٍ قراءة الفاتورة…");
    try {
      const { readBill } = await import("@/lib/billReader");
      const r = await readBill(f, f.name, (v) => setReading(v), ctx.mode === "cloud");
      if (r.amount) setTyped(String(r.amount));
      if (r.vendor) setNote(r.vendor);
      if (r.date && r.date.startsWith(key)) setDay(r.date);
      setReading(r.amount ? null : "ما قدرنا نقرأ المبلغ. اكتبه بنفسك");
    } catch {
      setReading("تعذّرت قراءة الفاتورة. اكتب المبلغ بنفسك");
    }
  };
  const [picked, setPicked] = useState<string | null>(null);
  const [day, setDay] = useState(prefill?.date?.startsWith(key) ? prefill.date : key === thisMonth ? today : key < thisMonth ? `${key}-${String(last).padStart(2, "0")}` : `${key}-01`);
  const [dating, setDating] = useState(false);
  const sms = prefill?.sms ?? null;
  const smsMonth = prefill?.date?.slice(0, 7) ?? null;
  // الدخل يتكرر إذا الوصف راتب، وتقدر تغيّره قبل الحفظ
  const [repeatSet, setRepeat] = useState<boolean | null>(null);
  const repeat = repeatSet ?? /راتب|salary/i.test(note);
  const [busy, setBusy] = useState(false);
  const guess = guessLine(note, lines);
  const choice = picked === "new" ? null : lines.find((l) => l.id === picked) ?? guess;
  const amount = padAmount(typed);
  const ok = !!amount && amount > 0;
  const dayOfMonth = Number((day || today).slice(8, 10)) || null;
  // المصروف بدون وصف ولا كرة يروح لكرة «متفرقات» وحدة بدل بنود كثيرة باسم «مصروف»
  const misc = lines.find((l) => l.kind === "variable" && l.title.trim() === "متفرقات");

  // ضغطتين سريعة على الزر ما تسجّل المبلغ مرتين
  const sending = useRef(false);
  const commit = async (line: MoneyLine, msg: string, entry: boolean) => {
    if (sending.current) return;
    sending.current = true;
    const stamp = new Date().toISOString();
    setBusy(true);
    try {
      if (!(await ctx.saveLines([{ ...line, updatedAt: stamp }], msg))) return;
      if (entry && amount) {
        const fxNote = smsCur && foreignAmount != null && rate ? `${foreignAmount} ${smsCur} بسعر ${rate}` : null;
        const e: MoneyLineEntry = { id: uuid(), householdId: line.householdId, lineId: line.id, amount, spentOn: day || today, note: [note.trim(), fxNote].filter(Boolean).join(" · ") || null, createdBy: null, createdAt: stamp };
        await ctx.entries.addEntry(e).catch(() => ctx.notify("سُجّل المبلغ، لكن تعذّر حفظ تفاصيله"));
      }
      onDone();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  const spend = () => {
    if (!ok || !amount) return;
    const into = choice ?? (!note.trim() ? misc : undefined);
    if (into) return void commit({ ...into, actual: Math.round(((into.actual ?? 0) + amount) * 100) / 100 }, `انضاف لـ${into.title}`, true);
    const name = note.trim() || "متفرقات";
    const base = newLine(plan, ctx.meId, { kind: "variable", monthKey: key, title: name, planned: 0, recurring: false });
    void commit({ ...base, actual: amount }, `انضافت كرة «${name}»`, true);
  };
  const income = () => {
    if (!ok) return;
    const name = (sms?.direction === "in" && sms.party ? (/حوال/.test(sms.label ?? "") ? `حوالة من ${sms.party}` : sms.party) : note.trim()) || (repeat ? "الراتب" : "دخل");
    const base = newLine(plan, ctx.meId, { kind: "income", monthKey: key, title: name, planned: amount ?? 0, recurring: repeat });
    void commit({ ...base, actual: amount, day: repeat ? dayOfMonth : null, note: sms?.label ?? null }, `انضاف «${name}» للدخل`, false);
  };
  const dayLabel = day === today ? "اليوم" : formatDay(day || today);

  return (
    <div className="space-y-3">
      {/* نفس ترتيب ورقة الإضافة في الأحداث والمشاريع: الوجهة، ثم الطرق الثلاث، ثم المبلغ والوصف، ثم الزرين */}
      <div className="add-dest"><Icon name="pin" size={16} /><span className="shrink-0 text-xs font-semibold text-ink-700">ينضاف إلى</span><b className="min-w-0 flex-1 truncate text-sm text-ink-900">{`مصروف البيت · ${formatMonth(key)}`}</b></div>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" onClick={onPaste} className="quick-way press is-paste"><Icon name="clipboard" size={16} /> لصق رسالة بنك</button>
        <button type="button" onClick={() => camera.current?.click()} className="quick-way press is-camera"><Icon name="camera" size={16} /> مسح الفاتورة</button>
        <button type="button" onClick={() => file.current?.click()} className="quick-way press is-file"><Icon name="upload" size={16} /> صورة أو PDF</button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" aria-label="كاميرا" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void scan(f); }} />
      <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" aria-label="ملف الفاتورة" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void scan(f); }} />
      {reading && <p role="status" className="rounded-2xl bg-sand-100 px-3 py-2 text-xs text-ink-700">{reading}</p>}
      {sms && (
        <div className="rounded-2xl border border-teal-900/10 bg-teal-50/70 px-3 py-2 text-xs text-ink-700">
          <b className="text-ink-900">{[sms.label, sms.direction === "in" ? "دخل" : sms.direction === "out" ? "مصروف" : null].filter(Boolean).join(" · ")}</b>
          {" · "}{[sms.party ? (sms.direction === "in" ? `من ${sms.party}` : sms.party) : null, sms.date ? formatDay(sms.date) : null].filter(Boolean).join(" · ")}
          {smsCur && foreignAmount != null && (
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-900">
              <span>{`المبلغ في الرسالة ${foreignAmount} ${smsCur} × السعر`}</span>
              <input inputMode="decimal" aria-label="سعر الصرف" className="num min-h-9 w-20 rounded-lg bg-white/60 px-2 text-center dark:bg-black/20" value={rateText || (fx.rate ? String(fx.rate) : "")} placeholder="السعر" onChange={(e) => { setRateText(e.target.value); setTyped(null); }} />
              <span>{converted != null ? `= ${money(converted)}` : ""}</span>
              <span className="block w-full text-ink-500">{rateText ? "سعر يدوي" : fx.hint}</span>
            </span>
          )}
          {smsMonth && smsMonth !== key && <button type="button" className="block min-h-9 font-semibold text-teal-800 underline" onClick={() => ctx.setMonthKey(smsMonth)}>{`تاريخها في ${formatMonth(smsMonth)}، سجّلها هناك`}</button>}
        </div>
      )}
      {key !== thisMonth && !sms && (
        <button type="button" className="block w-full rounded-2xl bg-saffron-100/80 px-3 py-2 text-start text-xs text-saffron-800" onClick={() => { onDone(); ctx.setMonthKey(thisMonth); }}>{`ينسجل في ${formatMonth(key)}، مو الشهر الحالي. اضغط هنا للشهر الحالي`}</button>
      )}
      <QuickPad value={typed} currency={ctx.cur} onChange={setTyped}>
        <label className="quick-field">
          <input aria-label="الوصف" placeholder="الوصف أو المتجر" autoComplete="off" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
        </label>
        {lines.length > 0 && (
          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
            {lines.map((l) => (
              <button key={l.id} type="button" aria-pressed={choice?.id === l.id} onClick={() => setPicked(choice?.id === l.id ? "new" : l.id)} className={cx("press min-h-10 shrink-0 rounded-full px-3 text-xs font-semibold", choice?.id === l.id ? "bg-teal-900 text-white" : "bg-teal-50 text-teal-900")}>
                {l.title}{l.kind === "fixed" ? " · ثابت" : ""}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-700">
          <span className="min-w-0">{choice ? `المصروف يروح لـ«${choice.title}»` : note.trim() ? `المصروف يصير كرة جديدة «${note.trim()}»` : "المصروف يروح لـ«متفرقات»"}{choice && choice.planned > 0 && <span className="text-ink-500">{` · باقي ${money(choice.planned - (choice.actual ?? 0))}`}</span>}</span>
          {dating ? (
            <input type="date" className="min-h-9 rounded-lg bg-sand-100 px-2" value={day} min={`${key}-01`} max={`${key}-${String(last).padStart(2, "0")}`} onChange={(e) => setDay(e.target.value)} aria-label="التاريخ" />
          ) : (
            <button type="button" className="min-h-9 font-semibold text-teal-800 underline" onClick={() => setDating(true)}>{dayLabel}</button>
          )}
          <button type="button" aria-pressed={repeat} className={cx("min-h-9 rounded-full px-2.5 font-semibold", repeat ? "bg-save-50 text-save-600" : "bg-sand-100 text-ink-700")} onClick={() => setRepeat(!repeat)}>{repeat ? "الدخل يتكرر كل شهر" : "الدخل مرة وحدة"}</button>
        </div>
      </QuickPad>
      <div className="add-pair">
        <button type="button" className={cx("press is-spend", sms?.direction === "out" && "is-suggest")} disabled={!ok || busy} onClick={spend}>− مصروف</button>
        <button type="button" className={cx("press is-income", sms?.direction === "in" && "is-suggest")} disabled={!ok || busy} onClick={income}>+ دخل</button>
      </div>
    </div>
  );
}

/** الكرة الثابتة: تم السداد، أو سداد جزئي، أو تغيير المبلغ */
function FixedSheet({ ctx, line, onDone, onEdit }: { ctx: PlanCtx; line: MoneyLine; onDone: () => void; onEdit: () => void }) {
  const { money } = ctx;
  const paid = line.actual ?? 0;
  const left = Math.max(0, Math.round((line.planned - paid) * 100) / 100);
  const [part, setPart] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const save = async (actual: number | null, msg: string) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      if (await ctx.saveLines([{ ...line, actual: actual == null ? null : Math.round(actual * 100) / 100, updatedAt: new Date().toISOString() }], msg)) onDone();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl bg-sand-100 p-2"><p className="text-2xs text-ink-500">المبلغ الشهري</p><p className="num font-bold">{money(line.planned)}</p></div>
        <div className="rounded-2xl bg-sand-100 p-2"><p className="text-2xs text-ink-500">سددت</p><p className="num font-bold">{money(paid)}</p></div>
        <div className="rounded-2xl bg-sand-100 p-2"><p className="text-2xs text-ink-500">باقي</p><p className={cx("num font-bold", left === 0 && "text-save-600")}>{money(left)}</p></div>
      </div>
      {line.day && <p className="text-xs text-ink-500">{`موعده يوم ${line.day} من كل شهر`}</p>}
      {left > 0 ? (
        <Button size="lg" className="w-full" disabled={busy} onClick={() => void save(line.planned, "تم السداد")}>{`تم السداد · ${money(left)}`}</Button>
      ) : (
        <p className="rounded-2xl bg-save-50 p-3 text-center text-sm font-semibold text-save-600">مسدد بالكامل هذا الشهر</p>
      )}
      {paid > line.planned + 0.004 && (
        <div className="rounded-2xl bg-over-50 p-3 text-sm text-over-600">
          <p className="font-semibold">{`دفعت ${money(paid)}، أكثر من مبلغه بـ ${money(paid - line.planned)}`}</p>
          <button type="button" className="mt-1 min-h-10 text-xs font-semibold underline" disabled={busy} onClick={() => void save(line.planned, "انصحح السداد")}>{`صحّحه لـ ${money(line.planned)}`}</button>
        </div>
      )}
      {left > 0 && (
        <Field label="سداد جزئي">
          <div className="flex gap-2">
            <AmountInput value={part} onCommit={setPart} nullable ariaLabel="مبلغ السداد الجزئي" />
            <Button variant="secondary" disabled={busy || !part || part <= 0} onClick={() => void save(Math.round((paid + (part ?? 0)) * 100) / 100, "انسجل السداد")}>سجّل</Button>
          </div>
        </Field>
      )}
      <Button variant="secondary" className="w-full" onClick={onEdit}>تغيير المبلغ أو الاسم</Button>
      {paid > 0 && (
        <button type="button" className="min-h-11 w-full text-center text-xs font-semibold text-ink-500 underline" disabled={busy} onClick={async () => { if (await ask(`تلغي السداد المسجل (${money(paid)}) لـ${line.title}؟`)) void save(null, "انلغى السداد"); }}>
          إلغاء السداد المسجل
        </button>
      )}
    </div>
  );
}

/** تفاصيل البند لما تضغط الكرة: كل صرف بتاريخه ووصفه، تعدله أو تحذفه. الإضافة من زر + بس */
function LineDetail({ ctx, line, canEdit, onEdit }: { ctx: PlanCtx; line: MoneyLine; canEdit: boolean; onEdit: () => void }) {
  const { money, monthKey: key } = ctx;
  const [log, setLog] = useState<MoneyLineEntry[] | null | undefined>(undefined);
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ amount: number | null; day: string; note: string }>({ amount: null, day: "", note: "" });
  const [busy, setBusy] = useState(false);
  const last = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0).getDate();
  useEffect(() => {
    let live = true;
    ctx.entries.listEntries(line).then((l) => live && setLog(l)).catch(() => live && setLog(null));
    return () => { live = false; };
  }, [ctx.entries, line]);
  const spent = line.actual ?? 0;
  const logged = Math.round((log ?? []).reduce((a, e) => a + e.amount, 0) * 100) / 100;
  const untracked = Math.round((spent - logged) * 100) / 100;
  const left = line.planned - spent;

  const change = async (e: MoneyLineEntry, next: { amount: number; day: string; note: string } | null) => {
    setBusy(true);
    try {
      const delta = (next?.amount ?? 0) - e.amount;
      await ctx.entries.deleteEntry(e);
      if (next) await ctx.entries.addEntry({ ...e, id: uuid(), amount: next.amount, spentOn: next.day, note: next.note.trim() || null, createdAt: new Date().toISOString() });
      const actual = Math.max(0, Math.round((spent + delta) * 100) / 100);
      if (await ctx.saveLines([{ ...line, actual, updatedAt: new Date().toISOString() }], next ? "انحفظ التعديل" : "انحذف الصرف")) {
        setLog((l) => (l ?? []).filter((x) => x.id !== e.id).concat(next ? [{ ...e, amount: next.amount, spentOn: next.day, note: next.note.trim() || null }] : []).sort((a, b) => b.spentOn.localeCompare(a.spentOn)));
        setOpen(null);
      }
    } catch {
      ctx.notify("تعذّر حفظ التعديل");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl bg-sand-100 p-2"><p className="text-2xs text-ink-500">صرفت</p><p className="num font-bold">{money(spent)}</p></div>
        <div className="rounded-2xl bg-sand-100 p-2"><p className="text-2xs text-ink-500">السقف</p><p className="num font-bold">{line.planned > 0 ? money(line.planned) : "بلا سقف"}</p></div>
        <div className="rounded-2xl bg-sand-100 p-2"><p className="text-2xs text-ink-500">{left < 0 ? "تجاوزت" : "باقي"}</p><p className={cx("num font-bold", left < 0 && "text-over-600")}>{line.planned > 0 ? money(Math.abs(left)) : "—"}</p></div>
      </div>
      <section aria-label="الصرف المسجل" className="space-y-1">
        <p className="text-sm font-semibold text-ink-700">الصرف المسجل</p>
        {log === undefined ? <p className="text-xs text-ink-500">يحمّل…</p> : log === null ? <p className="text-xs text-ink-500">تعذّر تحميل التفاصيل الحين.</p> : log.length === 0 && untracked <= 0 ? (
          <p className="text-xs text-ink-500">ما سجلت صرف هنا لسا. سجّله من زر + تحت.</p>
        ) : (
          <ul className="divide-y divide-sand-100 rounded-2xl border border-sand-200">
            {log.map((e) => (
              <li key={e.id} className="px-3 py-2 text-sm">
                <button type="button" disabled={!canEdit} onClick={() => { setOpen(open === e.id ? null : e.id); setDraft({ amount: e.amount, day: e.spentOn, note: e.note ?? "" }); }} className="flex min-h-11 w-full items-center gap-2 text-start">
                  <span className="num w-20 shrink-0 text-xs text-ink-500">{e.spentOn}</span>
                  <span className="min-w-0 flex-1 truncate">{e.note || "بدون وصف"}</span>
                  <span className="num shrink-0 font-semibold">{money(e.amount)}</span>
                </button>
                {open === e.id && (
                  <div className="space-y-2 pb-2 pt-1">
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="المبلغ"><AmountInput value={draft.amount} onCommit={(v) => setDraft((d) => ({ ...d, amount: v }))} nullable ariaLabel="مبلغ الصرف" /></Field>
                      <Field label="التاريخ"><TextInput type="date" value={draft.day} min={`${key}-01`} max={`${key}-${String(last).padStart(2, "0")}`} onChange={(ev) => setDraft((d) => ({ ...d, day: ev.target.value }))} aria-label="تاريخ الصرف" /></Field>
                    </div>
                    <Field label="الوصف"><TextInput value={draft.note} maxLength={120} onChange={(ev) => setDraft((d) => ({ ...d, note: ev.target.value }))} aria-label="وصف الصرف" /></Field>
                    <div className="flex gap-2">
                      <Button className="flex-1" disabled={busy || !draft.amount || draft.amount <= 0} onClick={() => void change(e, { amount: draft.amount ?? 0, day: draft.day || e.spentOn, note: draft.note })}>حفظ</Button>
                      <Button variant="danger" disabled={busy} onClick={async () => { if (await ask(`حذف صرف ${money(e.amount)}؟ ينطرح من ${line.title}.`)) void change(e, null); }}>حذف</Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
            {untracked > 0 && (
              <li className="flex items-center gap-2 px-3 py-2 text-sm text-ink-500">
                <span className="min-w-0 flex-1">مبلغ مسجل بدون تفاصيل</span>
                <span className="num shrink-0 font-semibold">{money(untracked)}</span>
              </li>
            )}
          </ul>
        )}
      </section>
      {canEdit && untracked !== 0 && log != null && (
        <button type="button" className="w-full text-center text-xs font-semibold text-ink-500 underline" disabled={busy} onClick={async () => {
          if (!(await ask(untracked > 0 ? `تشيل ${money(untracked)} المسجلة بدون تفاصيل من ${line.title}؟` : `تصحح مجموع ${line.title} ليطابق الصرف المسجل؟`))) return;
          await ctx.saveLines([{ ...line, actual: logged, updatedAt: new Date().toISOString() }], "انصحح المجموع");
        }}>
          {untracked > 0 ? "شيل المبلغ اللي بدون تفاصيل" : "صحّح المجموع ليطابق الصرف المسجل"}
        </button>
      )}
      {canEdit && <Button variant="secondary" className="w-full" onClick={onEdit}>تعديل البند: الاسم والسقف والحذف</Button>}
    </div>
  );
}

// ------------------------------------------------------------

function SavingCard({ ctx, closed, onSave }: { ctx: PlanCtx; closed: boolean; onSave: (k: "emergency" | "investment") => void }) {
  const { plan, monthKey: key, money } = ctx;
  const rows = (["emergency", "investment"] as const).map((k) => ({ k, s: savingStatus(plan, key, k) })).filter((r) => r.s.pocket && (r.s.suggested > 0 || r.s.done > 0));
  if (!rows.length) return null;
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2.5">
        <IconChip name="coins" size={18} className="sm" />
        <div>
          <h3 className="font-display text-lg font-bold leading-tight text-teal-900">الادخار</h3>
          <p className="text-xs text-ink-500">نقترح المبلغ حسب نسبك، وأنت تقرر كم تحوّل</p>
        </div>
      </div>
      <div className="mt-3 space-y-3">
        {rows.map(({ k, s }) => {
          const left = Math.max(0, Math.round((s.suggested - s.done) * 100) / 100);
          const pct = s.suggested > 0 ? Math.min(100, (s.done / s.suggested) * 100) : 100;
          return (
            <div key={k}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{s.pocket!.name}</p>
                  <p className="text-xs text-ink-500">
                    حوّلت <span className="num">{money(s.done)}</span> من <span className="num">{money(s.suggested)}</span>
                    {s.rule.mode === "percent" ? ` (${s.rule.value}٪)` : ""}
                  </p>
                </div>
                {ctx.canEdit && !closed && left > 0 ? (
                  <Button size="sm" variant="secondary" onClick={() => onSave(k)}>
                    حوّل {money(left)}
                  </Button>
                ) : (
                  s.done > 0 && <Badge tone="save">تم</Badge>
                )}
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-teal-900/[0.07]">
                <div className="bar-fill h-full rounded-full bg-saffron-500" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function SavingForm({ ctx, kind, onDone }: { ctx: PlanCtx; kind: "emergency" | "investment"; onDone: () => void }) {
  const s = savingStatus(ctx.plan, ctx.monthKey, kind);
  const suggested = Math.max(0, Math.round((s.suggested - s.done) * 100) / 100);
  const [amount, setAmount] = useState<number | null>(suggested);
  const [sending, setSending] = useState(false);
  const lock = useRef(false);
  if (!s.pocket) return null;
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-700">
        من متبقي {formatMonth(ctx.monthKey)} إلى فائض <b>{s.pocket.name}</b>.
      </p>
      <Field label="المبلغ" hint={amount !== suggested ? `المقترح ${ctx.money(suggested)}. نحفظ المقترح واللي اخترته.` : "هذا المقترح حسب نسبتك. عدّله إذا تبي."}>
        <AmountInput value={amount} onCommit={setAmount} nullable ariaLabel="مبلغ الادخار" className="h-12 text-lg" />
      </Field>
      <Button
        size="lg"
        className="w-full"
        disabled={sending || !amount || amount <= 0}
        onClick={async () => {
          if (lock.current) return;
          lock.current = true;
          const tr = makeTransfer(ctx.plan, ctx.profile.id, {
            fromKind: "month",
            fromRef: ctx.monthKey,
            toKind: "pocket",
            toRef: s.pocket!.id,
            amount: amount ?? 0,
            suggested,
            reason: "saving",
            monthKey: ctx.monthKey,
          });
          setSending(true);
          const latest = await ctx.reread();
          const shut = !!latest && transfersIssue(latest, [tr]) === "closed";
          if (shut) ctx.notify(`${formatMonth(ctx.monthKey)} أُقفل من جهاز آخر.`);
          const ok = !!latest && !shut && (await ctx.saveTransfers([tr], "تم التحويل"));
          lock.current = false;
          setSending(false);
          if (ok) onDone();
        }}
      >
        ✓ تم التحويل
      </Button>
    </div>
  );
}

// ------------------------------------------------------------

function CloseForm({ ctx, onDone }: { ctx: PlanCtx; onDone: () => void }) {
  const { plan, monthKey: key, money } = ctx;
  const base = closePreview(plan, key, {});
  const [amount, setAmount] = useState<number | null>(base.suggestedTreasury);
  const positive = base.remaining >= 0;
  const p = closePreview(plan, key, positive ? { toTreasury: amount ?? 0 } : { fromTreasury: amount ?? 0 });
  const pendingLines = plan.lines.filter((l) => l.monthKey === key && l.actual == null && l.kind !== "variable");
  const [busy, setBusy] = useState(false);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-teal-50 p-4 text-center">
        <p className="text-xs text-teal-700">{positive ? "المتبقي" : "العجز"}</p>
        <p className={cx("num font-display text-3xl font-bold", positive ? "text-teal-900" : "text-over-600")}>{money(Math.abs(base.remaining))}</p>
      </div>
      {pendingLines.length > 0 && (
        <p className="rounded-xl bg-saffron-100 px-3 py-2 text-xs text-saffron-800">
          {pendingLines.length === 1 ? "فيه سطر" : `فيه ${pendingLines.length} أسطر`} ما سجلت مبلغه الفعلي ({pendingLines.slice(0, 3).map((l) => l.title).join("، ")}). الإقفال يحسبه صفر.
        </p>
      )}
      {base.treasury ? (
        <Field
          label={positive ? "للخزينة" : "اسحب من الخزينة"}
          hint={
            positive
              ? `المقترح كل المتبقي ${money(base.suggestedTreasury)}. الباقي يترحّل للشهر الجاي.`
              : `رصيد الخزينة ${money(base.treasuryBalance)}. المقترح ${money(base.suggestedTreasury)}، والباقي عجز يترحّل.`
          }
        >
          <AmountInput value={amount} onCommit={(v) => setAmount(v ?? 0)} ariaLabel="مبلغ الخزينة" className="h-12 text-lg" />
        </Field>
      ) : (
        <p className="text-xs text-ink-500">ما فيه خزينة، فالمتبقي كله يترحّل.</p>
      )}
      <dl className="space-y-1.5 rounded-2xl bg-sand-100/70 p-3 text-sm">
        <div className="flex justify-between">
          <dt>{positive ? "يروح للخزينة" : "يُسحب من الخزينة"}</dt>
          <dd className="num font-bold">{money(p.amount)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>{p.carry >= 0 ? "يترحّل فائضاً للشهر الجاي" : "يترحّل عجزاً على الشهر الجاي"}</dt>
          <dd className={cx("num font-bold", p.carry < 0 && "text-over-600")}>{money(Math.abs(p.carry))}</dd>
        </div>
      </dl>
      <Button
        size="lg"
        className="w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const latest = await ctx.reread();
          const now = latest && closePreview(latest, key, {});
          const shut = !!latest && isClosed(latest, key);
          if (!latest || !now || shut || now.remaining !== base.remaining || (!positive && now.treasuryBalance !== base.treasuryBalance)) {
            if (now) {
              setAmount(now.suggestedTreasury);
              ctx.notify(shut ? `${formatMonth(key)} أُقفل من جهاز آخر.` : "تغيّرت أرقام الشهر من جهاز آخر. راجعها ثم أقفل.");
            }
            setBusy(false);
            if (shut) onDone();
            return;
          }
          const { transfers, month } = buildClose(latest, key, positive ? { toTreasury: amount ?? 0 } : { fromTreasury: amount ?? 0 }, ctx.profile.id);
          const ok = (await ctx.saveTransfers(transfers)) && (await ctx.saveMonth(month, `أُقفل ${formatMonth(key)}`));
          setBusy(false);
          if (ok) onDone();
        }}
      >
        أقفل الشهر
      </Button>
      {plan.members.length > 1 && <p className="text-center text-xs text-ink-500">يوصل تنبيه لأفراد البيت أن الشهر أُقفل.</p>}
    </div>
  );
}

function ClosedCard({ ctx }: { ctx: PlanCtx }) {
  const { plan, monthKey: key, money } = ctx;
  const m = monthOf(plan, key);
  const ts = closeTransfersOf(plan, key);
  const [confirm, setConfirm] = useState(false);
  const issue = reopenIssue(plan, key);
  const label = (r: string, note: string | null) => (r === "close" ? "للخزينة" : r === "withdraw" ? "من الخزينة لسد العجز" : note === "عجز مرحّل" ? "عجز مرحّل للشهر الجاي" : "مرحّل للشهر الجاي");
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <p className="font-display text-lg font-bold text-teal-900">الشهر مقفل</p>
        <Badge tone="teal">{m.closedAt ? new Intl.DateTimeFormat(dateLocale(), { day: "numeric", month: "short" }).format(new Date(m.closedAt)) : "مقفل"}</Badge>
      </div>
      <ul className="mt-2 space-y-1 text-sm">
        {ts.map((x) => (
          <li key={x.id} className="flex justify-between gap-3">
            <span className="text-ink-700">
              {label(x.reason, x.note)}
              {x.suggested != null && x.suggested !== x.amount && <span className="text-xs text-ink-500"> (المقترح {money(x.suggested)})</span>}
            </span>
            <span className="num font-bold">{money(x.amount)}</span>
          </li>
        ))}
        {ts.length === 0 && <li className="text-ink-500">ما فيه متبقي ولا عجز.</li>}
      </ul>
      {ctx.manager && isYearClosed(plan, key.slice(0, 4)) && (
        <p className="mt-3 text-xs text-ink-500">سنة {key.slice(0, 4)} مقفلة. افتحها من تبويب السنة لو تبي تعدّل هذا الشهر.</p>
      )}
      {ctx.manager && !isYearClosed(plan, key.slice(0, 4)) &&
        (issue ? (
          <p className="mt-3 text-xs text-ink-500">
            {issue === "next" ? `الشهر التالي مقفل ومبني على متبقي هذا الشهر. افتح ${formatMonth(addMonths(key, 1))} أولًا.` : "متبقي هذا الشهر صُرف من الخزينة. أودع فيها ما يغطيه قبل إعادة الفتح."}
          </p>
        ) : confirm ? (
          <div className="mt-3 flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={async () => {
                const latest = await ctx.reread();
                if (!latest || !isClosed(latest, key)) return;
                if (reopenIssue(latest, key)) return ctx.notify("تغيّرت الأرقام من جهاز آخر، فما ينفتح الشهر الآن.");
                if (await ctx.saveMonth(reopen(latest, key, ctx.profile.id))) await ctx.removeTransfers(closeTransfersOf(latest, key).map((x) => x.id), "رجع الشهر مفتوحاً");
              }}
            >
              أعد فتحه وألغِ تحويلات الإقفال
            </Button>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              تراجع
            </Button>
          </div>
        ) : (
          <button className="mt-3 text-xs font-semibold text-teal-700 underline underline-offset-4" onClick={() => setConfirm(true)}>
            إعادة فتح الشهر
          </button>
        ))}
    </Card>
  );
}


/** تاريخ اليوم بتوقيت الجهاز YYYY-MM-DD */
function localDay(d = new Date()): string {
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

/** «لو اشتريت جوال بـ 1,500 كم يبقى لي؟»: تجربة على الرقم فقط، ما تسجّل شي */
function PurchaseSim({ spendable, days, money }: { spendable: number; days: number; money: (v: number) => string }) {
  const [price, setPrice] = useState<number | null>(null);
  const left = price != null && price > 0 ? Math.round((spendable - price) * 100) / 100 : null;
  return (
    <details className="mt-2 border-t border-ink-900/10 pt-2 text-sm">
      <summary className="cursor-pointer font-semibold text-teal-800">لو اشتريت شي، كم يبقى لي؟</summary>
      <label className="mt-2 block text-xs text-ink-500">السعر
        <AmountInput value={price} onCommit={setPrice} nullable ariaLabel="سعر الشراء" className="mt-1 h-11" />
      </label>
      {left != null && (
        <p className={cx("mt-2", left < 0 && "text-over-600")}>
          {left >= 0
            ? <>يبقى لك <b className="num">{money(left)}</b>{days > 0 && <>، يعني <b className="num">{money(Math.round((left / days) * 100) / 100)}</b> باليوم لمدة <b className="num">{days}</b> يوم</>}.</>
            : <>ما يكفي. ينقصك <b className="num">{money(-left)}</b> لين الراتب.</>}
          <span className="block text-xs text-ink-500">تجربة بس، ما انسجل شي.</span>
        </p>
      )}
    </details>
  );
}
