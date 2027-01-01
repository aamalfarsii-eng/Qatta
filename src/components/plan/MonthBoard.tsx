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
  newLine,
  reopen,
  reopenIssue,
  transfersIssue,
  savingStatus,
  startMonth,
  isYearClosed,
} from "@/lib/plan";
import { participantSummary } from "@/lib/accounting";
import { addMonths, formatMonth, monthView, prevMonthKey } from "@/lib/monthly";
import { WaveRule } from "../art/SeaArt";
import { AmountInput, Badge, Button, canAutoFocus, Card, DeleteIcon, EmptyState, Field, Segmented, Select, Sheet, TextInput, Toggle, cx } from "../ui";
import { SmartImport } from "../events/lazyTools";
import { QuickPad } from "../events/QuickPad";
import { Envelope } from "./Envelope";
import { clipboardText, padAmount } from "@/lib/quickAdd";
import { formatAmount } from "@/lib/format";
import type { PlanCtx } from "./PlanHome";
import { Icon, IconChip } from "../Icon";
import { dateLocale } from "@/lib/i18n";

const KIND_HINTS: Record<LineKind, string> = {
  income: "الراتب يتكرر كل شهر، والحوالات والدخل الإضافي لهذا الشهر بس",
  fixed: "نفس المبلغ كل شهر، وتنتقل للشهر الجاي لحالها",
  variable: "يتغير مبلغها كل شهر. لكل واحد سقف، والماء الباقي منه",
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
  const [typed, setTyped] = useState("");
  const [payAmount, setPayAmount] = useState<number | null>(null);
  const setPaying = (l: MoneyLine | null, amount: number | null = null) => { setPayAmount(amount); setPayingLine(l); };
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
    setEditing({ isNew: true, line: kind === "variable" && amount ? { ...line, actual: amount } : line });
  };
  // زر + السفلي: اختيار نوع السطر لهذا الشهر
  useEffect(() => { if (choosing) setTyped(""); }, [choosing]);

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
            أضف الدخل المتوقع ثم المصاريف. الثابت منها يتكرر الشهور الجاية تلقائياً.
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

      {/* مصاريف الشهر بسقوفها فوق، ثم الدخل، والثابت آخر شي */}
      {(["variable", "income", "fixed"] as const).map((kind) => (
        <Fragment key={kind}>
        {/* الالتزامات القريبة جزء من الثابتة، فتظهر فوقها مباشرة لا أول الصفحة */}
        {kind === "fixed" && (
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
          lines={lines.filter((l) => l.kind === kind)}
          hidden={plan.hidden.find((h) => h.monthKey === key && h.kind === kind) ?? null}
          canAdd={ctx.canEdit && !closed}
          canEditLine={canEditLine}
          onAdd={() => addLine(kind)}
          onOpen={(l) => setEditing({ line: l, isNew: false })}
          onPay={(l) => setPaying(l)}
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

      <Sheet open={choosing} onClose={() => setChoosing(false)} title={`سجّل صرف · ${formatMonth(key)}`}>
        {!ctx.canEdit || closed ? <p className="text-sm text-ink-700">{closed ? "هذا الشهر مقفل. افتحه من أسفل الصفحة أو انتقل للشهر الجاي لإضافة سطر." : "صلاحيتك هنا مشاهدة فقط."}</p> : <div className="space-y-2">
          <button type="button" onClick={() => void clipboardText().then((text) => { setChoosing(false); setPasting(text); })} className="quick-way is-paste press w-full !min-h-14 !grid-flow-col !content-center !justify-center !gap-2">
            <Icon name="clipboard" size={20} /> لصق رسالة بنك
          </button>
          <QuickPad value={typed} currency={ctx.cur} onChange={setTyped} />
          {envelopes.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold text-ink-700">على أي مصروف؟</p>
              <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
                {envelopes.map((l) => <button key={l.id} type="button" onClick={() => { setChoosing(false); setPaying(l, padAmount(typed)); }} className="press min-h-11 shrink-0 rounded-xl bg-teal-50 px-3.5 text-sm font-semibold text-teal-900">{l.title}</button>)}
              </div>
            </div>
          )}
          <p className="pt-1 text-xs font-semibold text-ink-700">{envelopes.length > 0 ? "أو بند جديد" : "أضف أول بند"}</p>
          {([["variable", "receipt", "مصروف جديد", "مثل مطاعم أو هدية: ينضاف كرة في مصاريف الشهر"]] as const).map(([k, ic, name, hint]) => (
            <button key={k} onClick={() => { setChoosing(false); addLine(k, padAmount(typed)); }} className="press flex w-full items-center gap-3 rounded-2xl bg-sand-100 px-4 py-3 text-start hover:bg-sand-200">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-teal-800"><Icon name={ic} size={19} /></span>
              <span className="min-w-0"><b className="block text-sm">{name}</b><span className="block text-xs text-ink-500">{hint}</span></span>
            </button>
          ))}
          <p className="pt-1 text-xs text-ink-500">الدخل تسجّله من بطاقة الدخل، والالتزامات الثابتة من بطاقتها.</p>
        </div>}
      </Sheet>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.isNew ? `إضافة: ${LINE_KIND_LABELS[editing.line.kind]}` : editing?.deleting ? "حذف السطر" : "تعديل السطر"}>
        {editing && <LineForm key={editing.line.id} ctx={ctx} line={editing.line} isNew={editing.isNew} deleting={editing.deleting} onDone={() => setEditing(null)} />}
      </Sheet>
      <Sheet open={!!paying} onClose={() => setPaying(null)} title={paying?.kind === "income" ? "وصل الدخل" : paying?.kind === "variable" ? "سجّل صرف" : "سجّل الدفع"}>
        {paying && <PayForm key={paying.id} ctx={ctx} line={paying} typed={payAmount} onDone={() => setPaying(null)} onEdit={canEditLine(paying) ? () => { const l = paying; setPaying(null); setEditing({ line: l, isNew: false }); } : undefined} />}
      </Sheet>
      <Sheet open={pasting != null} onClose={() => setPasting(null)} title="لصق رسالة بنك">
        {pasting != null && <SmartImport event={{ baseCurrency: ctx.cur }} pasted={pasting} onUse={(d) => { setPasting(null); addLine("variable", d.actualAmount != null ? Math.round(d.actualAmount * (d.exchangeRate ?? 1) * 100) / 100 : null, d.title ?? ""); }} />}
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
  onDelete,
}: {
  ctx: PlanCtx;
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
  return (
    <Card className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <IconChip e={KIND_ART[kind]} size={18} className="sm shrink-0" />
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold leading-tight text-teal-900">{LINE_KIND_LABELS[kind]}</h3>
            <p className="text-xs text-ink-500">{KIND_HINTS[kind]}</p>
          </div>
        </div>
        <div className="shrink-0 whitespace-nowrap text-left">
          <p className="text-2xs text-ink-500">{kind === "income" ? "وصل" : kind === "fixed" ? "دفعت" : "صرفت"}</p>
          <p className={cx("num text-base font-bold", over ? "text-over-600" : "text-ink-900")}>{money(actual)}</p>
          <p className="text-xs text-ink-500">
            {kind === "variable" ? "من سقف" : kind === "income" ? "من المتوقع" : "من"} <span className="num">{money(planned)}</span>
          </p>
        </div>
      </div>
      {kind === "variable" && lines.length > 0 && (
        <ul className="envelopes is-globes">
          {lines.map((l, i) => (
            <Fragment key={l.id}>
              <Envelope line={l} at={i} open={false} money={money} amount={(v) => formatAmount(v, ctx.cur)} onPick={() => (canEditLine(l) ? onPay(l) : undefined)} />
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
      {canAdd && (
        <button type="button" onClick={onAdd} className="press w-full border-t border-teal-900/[0.06] py-3 text-sm font-semibold text-teal-700 hover:bg-teal-50/60">
          {kind === "income" ? "+ سجّل دخل (راتب، حوالة واردة…)" : kind === "fixed" ? "+ أضف التزام ثابت" : "+ بند جديد في مصاريف الشهر"}
        </button>
      )}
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

  return (
    <div className="space-y-4">
      {(isNew || d.kind !== "income") && (
        <Field label={isNew ? "النوع" : "مكانه"} hint={d.kind === "fixed" ? "الثابت يتكرر كل شهر تلقائيًا" : d.kind === "variable" ? "ينضاف لمصاريف هذا الشهر بس" : undefined}>
          <Segmented
            value={d.kind}
            onChange={(kind) => { setKindPicked(true); set({ kind, recurring: kind !== "variable" }); }}
            options={isNew ? [
              { value: "income", label: "دخل" },
              { value: "variable", label: "مصاريف الشهر" },
              { value: "fixed", label: "ثابت" },
            ] : [
              { value: "variable", label: "مصاريف الشهر" },
              { value: "fixed", label: "ثابت" },
            ]}
          />
        </Field>
      )}
      <Field label="الاسم">
        <TextInput autoFocus={isNew && canAutoFocus()} value={d.title} onChange={(e) => setTitle(e.target.value)} placeholder={d.kind === "income" ? "الراتب" : d.kind === "fixed" ? "الإيجار" : "المقاضي"} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={d.kind === "income" ? "المتوقع" : d.kind === "variable" ? "السقف الشهري (اختياري)" : "المخطط"}>
          <AmountInput value={d.planned} onCommit={(v) => set(isNew && d.kind === "income" && !d.recurring && d.actual == null ? { planned: v ?? 0, actual: v ?? null } : { planned: v ?? 0 })} ariaLabel="المبلغ المخطط" className="h-12 text-lg" />
        </Field>
        <Field label={d.kind === "income" ? "اللي وصل فعلاً" : d.kind === "variable" ? "صرفت منه" : "المدفوع فعلاً"} hint="فاضي = لسا">
          <AmountInput value={d.actual} onCommit={(v) => set({ actual: v })} nullable ariaLabel="المبلغ الفعلي" className="h-12 text-lg" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {ctx.manager && plan.members.length > 1 ? (
          <Field label={d.kind === "income" ? "دخل مين؟" : "مين يدفعه؟"}>
            <Select value={d.ownerId} onChange={(e) => set({ ownerId: e.target.value })}>
              {plan.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <span />
        )}
        <Field label="يوم الشهر" hint="اختياري">
          <AmountInput value={d.day} onCommit={(v) => set({ day: v == null ? null : Math.min(31, Math.max(1, Math.round(v))) })} nullable ariaLabel="يوم الشهر" />
        </Field>
      </div>
      <div className="space-y-2 rounded-2xl bg-sand-100/70 p-3">
        <Toggle checked={d.recurring} onChange={(recurring) => set({ recurring })} label="يتكرر كل شهر" hint="ينضاف تلقائي كل شهر جديد" />
        {mine && plan.members.length > 1 && (
          <Toggle checked={d.isPrivate} onChange={(isPrivate) => set({ isPrivate })} label="خاص فيني" hint="يدخل مبلغه في مجموع البيت بدون اسم أو تفاصيل" />
        )}
      </div>
      <Field label="ملاحظة" hint="اختياري">
        <TextInput value={d.note ?? ""} onChange={(e) => set({ note: e.target.value || null })} />
      </Field>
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
          <button type="button" className="w-full text-center text-xs font-semibold text-ink-500 hover:text-over-600" onClick={() => setConfirmDelete(true)}>
            حذف السطر
          </button>
        ))}
    </div>
  );
}


// ------------------------------------------------------------

/** «وصل» و«تم الدفع» و«صرف»: المبلغ نفسه جاهز ويتعدّل */
function PayForm({ ctx, line: shown, typed = null, onDone, onEdit }: { /** مبلغ كُتب في ورقة الإضافة */ typed?: number | null; ctx: PlanCtx; line: MoneyLine; onDone: () => void; /** تعديل البند نفسه (الاسم والسقف والحذف) */ onEdit?: () => void }) {
  const variable = shown.kind === "variable";
  const [amount, setAmount] = useState<number | null>(variable ? typed : shown.actual ?? shown.planned);
  const [total, setTotal] = useState<number | null>(shown.actual);
  const stamp = new Date().toISOString();
  const today = localDay();
  const [day, setDay] = useState(shown.monthKey === today.slice(0, 7) ? today : shown.monthKey + "-01");
  // الصرف ينسجل في شهر تاريخه: لو للبند نسخة في ذاك الشهر تنسجل فيها، وإلا في البند المفتوح مع تنبيه
  const dayMonth = (day || today).slice(0, 7);
  const sameSeries = (l: MoneyLine) => (l.seriesId ?? l.id) === (shown.seriesId ?? shown.id) || l.title.trim() === shown.title.trim();
  const routed = shown.kind === "variable" && dayMonth !== shown.monthKey ? ctx.plan.lines.find((l) => l.kind === "variable" && l.monthKey === dayMonth && sameSeries(l)) : undefined;
  const line = routed ?? shown;
  const left = line.planned - (line.actual ?? 0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  /** null: سجل الحركات غير متاح (لم يُنشأ جدوله بعد) */
  const [log, setLog] = useState<MoneyLineEntry[] | null>(null);
  useEffect(() => {
    if (!variable) return;
    let live = true;
    ctx.entries.listEntries(line).then((l) => live && setLog(l)).catch(() => live && setLog(null));
    return () => {
      live = false;
    };
  }, [ctx.entries, line, variable]);

  if (variable) {
    return (
      <div className="space-y-4">
        <p className="font-semibold">{line.title}</p>
        <Field label="صرفت الحين" hint={line.planned > 0 ? `باقي من السقف ${ctx.money(left)}` : undefined}>
          <AmountInput value={amount} onCommit={setAmount} nullable ariaLabel="مبلغ الصرف" className="h-12 text-lg" />
        </Field>
        {log && (
          <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-2">
            <Field label="التاريخ">
              <TextInput type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} aria-label="تاريخ الصرف" />
            </Field>
            <Field label="ملاحظة (اختياري)">
              <TextInput value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="مثل: بنزين، سوبرماركت" aria-label="ملاحظة الصرف" />
            </Field>
          </div>
        )}
        <Button
          size="lg"
          className="w-full"
          disabled={!amount || amount <= 0 || busy}
          onClick={async () => {
            const value = amount ?? 0;
            setBusy(true);
            try {
              if (!(await ctx.saveLines([{ ...line, actual: Math.round(((line.actual ?? 0) + value) * 100) / 100, updatedAt: stamp }], "سُجّل"))) return;
              if (log) {
                const entry: MoneyLineEntry = { id: uuid(), householdId: line.householdId, lineId: line.id, amount: value, spentOn: day || today, note: note.trim() || null, createdBy: null, createdAt: stamp };
                await ctx.entries.addEntry(entry).catch(() => ctx.notify("سُجّل المبلغ، لكن تعذّر حفظ تفاصيل الحركة"));
              }
              onDone();
            } finally {
              setBusy(false);
            }
          }}
        >
          أضف للمصروف
        </Button>
        {variable && dayMonth !== shown.monthKey && (
          <p className="text-xs text-saffron-800">{routed ? `ينسجل في ${shown.title} لشهر ${formatMonth(dayMonth)} حسب التاريخ` : `التاريخ في ${formatMonth(dayMonth)}، وينسجل في ${formatMonth(shown.monthKey)}`}</p>
        )}
        {log && log.length > 0 && (
          <section aria-label="آخر الحركات" className="space-y-1">
            <p className="text-sm font-semibold text-ink-700">آخر الحركات</p>
            <ul className="divide-y divide-sand-100 rounded-2xl border border-sand-200">
              {log.slice(0, 20).map((e) => (
                <li key={e.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <span className="num w-20 shrink-0 text-xs text-ink-500">{e.spentOn}</span>
                  <span className="min-w-0 flex-1 truncate">{e.note || "بدون ملاحظة"}</span>
                  <span className="num shrink-0 font-semibold">{ctx.money(e.amount)}</span>
                  {ctx.canEdit && (
                    <button
                      type="button"
                      className="grid size-11 shrink-0 place-items-center rounded-full text-ink-500 hover:bg-over-50"
                      aria-label={`حذف حركة ${ctx.money(e.amount)}`}
                      disabled={busy}
                      onClick={async () => {
                        if (!(await ask(`حذف حركة ${ctx.money(e.amount)}؟ يُطرح المبلغ من مجموع ${line.title}.`))) return;
                        setBusy(true);
                        try {
                          await ctx.entries.deleteEntry(e);
                          const next = Math.max(0, Math.round(((line.actual ?? 0) - e.amount) * 100) / 100);
                          if (await ctx.saveLines([{ ...line, actual: next, updatedAt: new Date().toISOString() }], "حُذفت الحركة")) onDone();
                        } catch {
                          ctx.notify("تعذّر حذف الحركة");
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      ✕
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {onEdit && ctx.canEdit && (
          <button type="button" onClick={onEdit} className="press w-full min-h-11 rounded-2xl bg-sand-100 text-sm font-semibold text-teal-800">تعديل البند: الاسم والسقف والحذف</button>
        )}
        <details className="rounded-2xl bg-sand-100/70 p-3">
          <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-ink-700">تصحيح المجموع (للأخطاء فقط)</summary>
          <Field label={`المجموع الحالي ${ctx.money(line.actual ?? 0)}`}>
            <div className="flex gap-2">
              <AmountInput value={total} onCommit={setTotal} nullable ariaLabel="مجموع المصروف" />
              <Button
                variant="secondary"
                onClick={async () => {
                  if (await ctx.saveLines([{ ...line, actual: total, updatedAt: stamp }], "حُفظ")) onDone();
                }}
              >
                حفظ
              </Button>
            </div>
          </Field>
        </details>
      </div>
    );
  }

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
