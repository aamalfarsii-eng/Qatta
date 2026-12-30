"use client";

import { waterLevel } from "@/lib/water";
import { useRef, useState } from "react";
import type { MoneyTransfer, Pocket } from "@/types/plan";
import { POCKET_KIND_LABELS } from "@/types/plan";
import { emergencyGoalHint, isClosed, makeTransfer, pocketBalance, pocketHistory, requestIssue, transfersIssue } from "@/lib/plan";
import { formatMonth } from "@/lib/monthly";
import { AmountInput, Badge, Button, Card, Field, Segmented, Select, Sheet, TextInput, cx } from "../ui";
import type { PlanCtx } from "./PlanHome";
import { Glyph } from "../Icon";
import { Tank } from "../visual/Tank";
import { dateLocale } from "@/lib/i18n";

const POCKET_ICON: Record<Pocket["kind"], string> = { treasury: "🪸", emergency: "🛟", investment: "🌱", custom: "🫙" };

type Move = { pocket: Pocket; dir: "in" | "out" };

export function PocketsView({ ctx }: { ctx: PlanCtx }) {
  const { plan, money } = ctx;
  const [open, setOpen] = useState<string | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const [editing, setEditing] = useState<Pocket | null>(null);
  const [adding, setAdding] = useState(false);
  const treasury = plan.pockets.find((p) => p.kind === "treasury" && !p.ownerId) ?? null;
  const others = plan.pockets.filter((p) => p !== treasury);
  const requests = plan.transfers.filter((t) => t.status === "requested");
  const pocketName = (id: string | null) => plan.pockets.find((p) => p.id === id)?.name ?? "فائض";

  return (
    <div className="space-y-4">
      {treasury && (
        <Card className="overflow-hidden">
          <Treasury balance={pocketBalance(plan, treasury.id)} goal={treasury.goal} id={treasury.id} money={money} />
          <PocketActions ctx={ctx} pocket={treasury} onMove={setMove} onHistory={() => setOpen(open === treasury.id ? null : treasury.id)} historyOpen={open === treasury.id} />
          {open === treasury.id && <History ctx={ctx} pocket={treasury} />}
        </Card>
      )}

      {requests.length > 0 && (
        <Card className="space-y-3 p-4">
          <p className="font-display text-lg font-bold text-teal-900">طلبات سحب</p>
          {requests.map((r) => (
            <RequestRow key={r.id} ctx={ctx} r={r} pocketName={pocketName(r.fromRef)} />
          ))}
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {others.map((p) => {
          const bal = pocketBalance(plan, p.id);
          const goal = p.goal ?? (p.kind === "emergency" ? emergencyGoalHint(plan) : 0);
          const pct = goal > 0 ? Math.min(100, (bal / goal) * 100) : 0;
          return (
            <Card key={p.id} className="overflow-hidden">
              <div className="flex items-start gap-3 p-4">
                <Ring pct={pct} icon={POCKET_ICON[p.kind]} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-display text-lg font-bold text-teal-900">{p.name}</p>
                    {p.ownerId && <Badge tone="saffron">شخصي</Badge>}
                  </div>
                  <p className="num text-xl font-bold text-ink-900">{money(bal)}</p>
                  {goal > 0 ? (
                    <p className="text-xs text-ink-500">
                      {p.goal ? "الهدف" : "هدف مقترح: دخل 3 أشهر"} <span className="num">{money(goal)}</span>
                      {pct >= 100 ? " · وصلت 🎉" : ` · ${Math.round(pct)}٪`}
                    </p>
                  ) : (
                    <p className="text-xs text-ink-500">{POCKET_KIND_LABELS[p.kind]}</p>
                  )}
                </div>
                {(ctx.manager || (p.ownerId && p.ownerId === ctx.meId)) && (
                  <button className="text-xs font-semibold text-teal-700" onClick={() => setEditing(p)}>
                    تعديل
                  </button>
                )}
              </div>
              <PocketActions ctx={ctx} pocket={p} onMove={setMove} onHistory={() => setOpen(open === p.id ? null : p.id)} historyOpen={open === p.id} />
              {open === p.id && <History ctx={ctx} pocket={p} />}
            </Card>
          );
        })}
      </div>

      {ctx.canEdit && (
        <Button variant="secondary" className="w-full" onClick={() => setAdding(true)}>
          + فائض جديد
        </Button>
      )}

      <Sheet open={!!move} onClose={() => setMove(null)} title={move ? (move.dir === "in" ? `إيداع في ${move.pocket.name}` : `سحب من ${move.pocket.name}`) : ""}>
        {move && <MoveForm ctx={ctx} move={move} onDone={() => setMove(null)} />}
      </Sheet>
      <Sheet open={!!editing || adding} onClose={() => {
          setEditing(null);
          setAdding(false);
        }} title={editing ? "تعديل الفائض" : "فائض جديد"}>
        {(editing || adding) && (
          <PocketForm
            key={editing?.id ?? "new"}
            ctx={ctx}
            pocket={editing}
            onDone={() => {
              setEditing(null);
              setAdding(false);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

/** خزينة الفائض: جرّة ماؤها بنسبة الهدف، وبلا هدف تقف في المنتصف لأن لا سقف نقيس عليه */
function Treasury({ balance, goal, id, money }: { balance: number; goal: number | null; id: string; money: (v: number) => string }) {
  const pct = goal ? (balance / goal) * 100 : balance > 0 ? 50 : 0;
  return (
    <div className="treasury">
      <span aria-hidden className="jar"><Tank level={waterLevel(pct, balance < 0, 0.08, 0.9)} over={balance < 0} of={id} drops={balance} /></span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-white/75">خزينة الفائض</p>
        <p className={cx("num truncate text-start text-2xl font-bold leading-snug", balance < 0 ? "stage-warn" : "treasury-sum")}>{money(balance)}</p>
        {!!goal && <p className="text-xs text-white/80"><span className="num">{Math.max(0, Math.round(pct))}٪</span> من الهدف <span className="num">{money(goal)}</span></p>}
        <p className="mt-1.5 text-xs leading-relaxed text-white/70">متبقي كل شهر يتجمع هنا، ومنها تسد العجز أو تموّل حدث.</p>
      </div>
    </div>
  );
}

function Ring({ pct, icon }: { pct: number; icon: string }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative grid size-14 shrink-0 place-items-center">
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="24" cy="24" r={r} fill="none" stroke="var(--ring-track, var(--color-teal-100))" strokeWidth="4" />
        <circle cx="24" cy="24" r={r} fill="none" stroke="var(--color-saffron-500)" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} className="bar-fill" />
      </svg>
      <span className="text-xl" aria-hidden>
        <Glyph e={icon} size={20} />
      </span>
    </span>
  );
}

function PocketActions({ ctx, pocket, onMove, onHistory, historyOpen }: { ctx: PlanCtx; pocket: Pocket; onMove: (m: Move) => void; onHistory: () => void; historyOpen: boolean }) {
  const mineOrShared = !pocket.ownerId || pocket.ownerId === ctx.meId;
  return (
    <div className="flex border-t border-teal-900/[0.06] text-sm font-semibold">
      {ctx.canEdit && mineOrShared && (
        <>
          <button className="press flex-1 py-2.5 text-teal-700 hover:bg-teal-50/60" onClick={() => onMove({ pocket, dir: "in" })}>
            إيداع
          </button>
          <button className="press flex-1 border-x border-teal-900/[0.06] py-2.5 text-teal-700 hover:bg-teal-50/60" onClick={() => onMove({ pocket, dir: "out" })}>
            {ctx.manager || pocket.ownerId ? "سحب" : "طلب سحب"}
          </button>
        </>
      )}
      <button className={cx("press flex-1 py-2.5 hover:bg-teal-50/60", historyOpen ? "text-teal-900" : "text-ink-500")} onClick={onHistory}>
        السجل
      </button>
    </div>
  );
}

function describe(ctx: PlanCtx, t: MoneyTransfer, pocketId: string): { label: string; sign: 1 | -1 } {
  const into = t.toKind === "pocket" && t.toRef === pocketId;
  const other = into ? { kind: t.fromKind, ref: t.fromRef } : { kind: t.toKind, ref: t.toRef };
  const ev = (id: string | null) => ctx.events.find((e) => e.id === id)?.name ?? "حدث";
  const where =
    other.kind === "month"
      ? `شهر ${formatMonth(other.ref ?? "")}`
      : other.kind === "pocket"
        ? `فائض ${ctx.plan.pockets.find((p) => p.id === other.ref)?.name ?? "شخصي"}`
        : other.kind === "event"
          ? `«${ev(other.ref)}»`
          : "خارج التطبيق";
  const verb: Record<MoneyTransfer["reason"], string> = {
    close: "متبقي",
    rollover: "ترحيل",
    saving: "ادخار من",
    withdraw: into ? "من" : "سحب إلى",
    deposit: "إيداع من",
    fund_event: "تمويل",
    event_return: "متبقي",
    move: into ? "نقل من" : "نقل إلى",
  };
  return { label: `${verb[t.reason]} ${where}`, sign: into ? 1 : -1 };
}

function History({ ctx, pocket }: { ctx: PlanCtx; pocket: Pocket }) {
  const items = pocketHistory(ctx.plan, pocket.id);
  const [all, setAll] = useState(false);
  if (!items.length) return <p className="px-4 pb-4 text-center text-xs text-ink-500">ما فيه حركات بعد.</p>;
  return (
    <ul className="divide-y divide-teal-900/[0.06] border-t border-teal-900/[0.06] bg-sand-50/50">
      {(all ? items : items.slice(0, 30)).map((t) => {
        const d = describe(ctx, t, pocket.id);
        return (
          <li key={t.id} className={cx("flex items-start justify-between gap-3 px-4 py-2.5 text-sm", t.status !== "done" && "opacity-60")}>
            <div className="min-w-0">
              <p className="truncate">{d.label}</p>
              <p className="text-xs text-ink-500">
                {new Intl.DateTimeFormat(dateLocale(), { day: "numeric", month: "short", year: "numeric" }).format(new Date(t.createdAt))}
                {t.note ? ` · ${t.note}` : ""}
                {t.status === "requested" ? " · بانتظار الموافقة" : t.status === "rejected" ? " · مرفوض" : ""}
                {t.suggested != null && t.suggested !== t.amount ? ` · المقترح ${ctx.money(t.suggested)}` : ""}
              </p>
            </div>
            <span className={cx("num shrink-0 font-bold", d.sign > 0 ? "text-save-600" : "text-ink-900")}>
              {d.sign > 0 ? "+" : "−"}
              {ctx.money(t.amount)}
            </span>
          </li>
        );
      })}
      {!all && items.length > 30 && (
        <li>
          <button type="button" className="min-h-11 w-full px-4 text-sm font-bold text-teal-800" onClick={() => setAll(true)}>
            {`عرض الكل (${items.length})`}
          </button>
        </li>
      )}
    </ul>
  );
}

function RequestRow({ ctx, r, pocketName }: { ctx: PlanCtx; r: MoneyTransfer; pocketName: string }) {
  const [amount, setAmount] = useState<number | null>(r.amount);
  const who = ctx.plan.members.find((m) => m.profileId === r.createdBy)?.displayName ?? "فرد";
  const mineRequest = r.createdBy === ctx.profile.id;
  const [busy, setBusy] = useState(false);
  const lock = useRef(false); // نقرتان قبل إعادة الرسم لا تسجلان الحركة مرتين
  const issue = requestIssue(ctx.plan, r, amount);
  const decide = async (status: "done" | "rejected") => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    const latest = await ctx.reread();
    if (latest) {
      const now = latest.transfers.find((t) => t.id === r.id);
      const problem = status === "done" ? requestIssue(latest, r, amount) : null;
      if (now?.status !== "requested") ctx.notify("الطلب تغيّر من جهاز آخر، وهذي آخر حالة له.");
      else if (problem === "balance") ctx.notify(`أكبر من الرصيد. المتاح ${ctx.money(pocketBalance(latest, r.fromRef ?? ""))}`);
      else if (problem === "closed") ctx.notify("الشهر مقفل. افتحه أولًا أو ارفض الطلب.");
      else if (!problem)
        await ctx.saveTransfers([{ ...r, status, amount: status === "done" ? (amount ?? r.amount) : r.amount, suggested: r.suggested ?? r.amount, decidedBy: ctx.profile.id, decidedAt: new Date().toISOString() }], status === "done" ? "تمت الموافقة" : "رُفض الطلب");
    }
    lock.current = false;
    setBusy(false);
  };
  return (
    <div className="rounded-2xl bg-sand-100/70 p-3">
      <p className="text-sm">
        <b>{who}</b> يطلب <b className="num">{ctx.money(r.amount)}</b> من {pocketName}
        {r.note ? `: ${r.note}` : ""}
      </p>
      {ctx.manager ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <AmountInput value={amount} onCommit={setAmount} nullable ariaLabel="المبلغ الموافق عليه" className="h-9 w-28" />
          <Button size="sm" disabled={busy || !!issue} onClick={() => decide("done")}>
            وافق
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => decide("rejected")}>
            ارفض
          </Button>
          {(issue === "balance" || issue === "closed") && (
            <p role="status" className="basis-full text-xs font-semibold text-over-600">
              {issue === "balance" ? `أكبر من الرصيد. المتاح ${ctx.money(pocketBalance(ctx.plan, r.fromRef ?? ""))}` : "الشهر مقفل. افتحه أولًا أو ارفض الطلب."}
            </p>
          )}
        </div>
      ) : (
        mineRequest && (
          <button className="mt-1 text-xs font-semibold text-ink-500 hover:text-over-600" onClick={() => ctx.removeTransfers([r.id], "أُلغي الطلب")}>
            إلغاء الطلب
          </button>
        )
      )}
    </div>
  );
}

/** إيداع وسحب ونقل. الطرف الآخر: الشهر الحالي، جيب، حدث، أو خارج التطبيق */
function MoveForm({ ctx, move, onDone }: { ctx: PlanCtx; move: Move; onDone: () => void }) {
  const { plan } = ctx;
  const { pocket, dir } = move;
  const balance = pocketBalance(plan, pocket.id);
  const [other, setOther] = useState<"month" | "pocket" | "event" | "external">("month");
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState("");
  // الإيداع من فائض مشترك سحبٌ منه، فهو للمدير. غيره يطلبه من بطاقة ذلك الفائض
  const targets = plan.pockets.filter((p) => p.id !== pocket.id && (p.ownerId ? p.ownerId === ctx.meId : dir === "out" || ctx.manager));
  const [pocketRef, setPocketRef] = useState(targets[0]?.id ?? "");
  const events = ctx.events.filter((e) => e.type !== "monthly");
  const [eventRef, setEventRef] = useState(events[0]?.id ?? "");
  const needsApproval = dir === "out" && !pocket.ownerId && !ctx.manager;
  const source = dir === "out" ? pocket : other === "pocket" ? plan.pockets.find((p) => p.id === pocketRef) : null;
  const tooMuch = !!source && (amount ?? 0) > pocketBalance(plan, source.id);
  // حركة على شهر مقفل تغيّر متبقيه بعد ما ترحّل، فيختل رصيد الخزينة والشهر التالي
  const monthClosed = other === "month" && isClosed(plan, ctx.monthKey);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false); // نقرتان قبل إعادة الرسم لا تسجلان الحركة مرتين

  const submit = async () => {
    if (lock.current || monthClosed || !amount || amount <= 0) return;
    if (other === "event" && !eventRef) return ctx.notify("اختر الحدث");
    if (other === "pocket" && !pocketRef) return ctx.notify("اختر الفائض");
    const ref = other === "month" ? ctx.monthKey : other === "pocket" ? pocketRef : other === "event" ? eventRef : null;
    const reason = other === "event" ? (dir === "out" ? "fund_event" : "event_return") : other === "pocket" ? "move" : dir === "out" ? "withdraw" : "deposit";
    const t = makeTransfer(plan, ctx.profile.id, {
      fromKind: dir === "out" ? "pocket" : other,
      fromRef: dir === "out" ? pocket.id : ref,
      toKind: dir === "out" ? other : "pocket",
      toRef: dir === "out" ? ref : pocket.id,
      amount,
      reason,
      note,
      monthKey: other === "month" ? ctx.monthKey : null,
      status: needsApproval ? "requested" : "done",
    });
    lock.current = true;
    setBusy(true);
    const latest = await ctx.reread();
    const problem = latest && transfersIssue(latest, [t]);
    if (problem === "balance") ctx.notify(`أكبر من الرصيد. المتاح ${ctx.money(pocketBalance(latest!, t.fromRef ?? ""))}`);
    if (problem === "closed") ctx.notify(`${formatMonth(ctx.monthKey)} مقفل. اختر جهة أخرى أو افتح الشهر أولًا.`);
    const ok = !!latest && !problem && (await ctx.saveTransfers([t], needsApproval ? "أُرسل الطلب لمدير الميزانية" : "تم"));
    lock.current = false;
    setBusy(false);
    if (ok) onDone();
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-700">
        الرصيد الحالي <b className="num">{ctx.money(balance)}</b>
      </p>
      <Field label={dir === "out" ? "إلى" : "من"} group>
        <Segmented
          value={other}
          onChange={setOther}
          options={[
            { value: "month", label: "الشهر" },
            { value: "pocket", label: "فائض" },
            { value: "event", label: "حدث" },
            { value: "external", label: dir === "out" ? "حر" : "خارج" },
          ]}
        />
      </Field>
      {monthClosed && <p role="status" className="text-xs font-semibold text-over-600">{formatMonth(ctx.monthKey)} مقفل. اختر جهة أخرى أو افتح الشهر أولًا.</p>}
      {other === "month" && !monthClosed && <p className="text-xs text-ink-500">{dir === "out" ? `يدخل لمتبقي ${formatMonth(ctx.monthKey)}.` : `يُخصم من متبقي ${formatMonth(ctx.monthKey)}.`}</p>}
      {other === "pocket" &&
        (targets.length ? (
          <Select value={pocketRef} onChange={(e) => setPocketRef(e.target.value)} aria-label="الفائض">
            {targets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        ) : (
          <p className="text-xs text-ink-500">ما فيه فائض ثاني.</p>
        ))}
      {other === "event" &&
        (events.length ? (
          <>
            <Select value={eventRef} onChange={(e) => setEventRef(e.target.value)} aria-label="الحدث">
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
            <p className="text-xs text-ink-500">{dir === "out" ? "تمويل للحدث من هذا الفائض." : "متبقي الحدث يرجع لهذا الفائض."}</p>
          </>
        ) : (
          <p className="text-xs text-ink-500">ما عندك أحداث بعد.</p>
        ))}
      <Field label="المبلغ" hint={tooMuch ? "أكبر من الرصيد" : undefined}>
        <AmountInput value={amount} onCommit={setAmount} nullable ariaLabel="المبلغ" className="h-12 text-lg" />
      </Field>
      <Field label="ملاحظة" hint={other === "external" ? "اكتب وش السبب، يظهر في السجل" : "اختياري"}>
        <TextInput value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <Button size="lg" className="w-full" disabled={busy || monthClosed || !amount || amount <= 0 || tooMuch} onClick={submit}>
        {needsApproval ? "أرسل الطلب" : dir === "out" ? "سحب" : "إيداع"}
      </Button>
      {needsApproval && <p className="text-center text-xs text-ink-500">السحب من الفائض المشترك يحتاج موافقة مدير الميزانية.</p>}
    </div>
  );
}

function PocketForm({ ctx, pocket, onDone }: { ctx: PlanCtx; pocket: Pocket | null; onDone: () => void }) {
  const [name, setName] = useState(pocket?.name ?? "");
  const [goal, setGoal] = useState<number | null>(pocket?.goal ?? null);
  const [personal, setPersonal] = useState(pocket ? !!pocket.ownerId : !ctx.manager);
  const [confirm, setConfirm] = useState(false);
  const hasMoves = pocket ? pocketHistory(ctx.plan, pocket.id).length > 0 : false;
  return (
    <div className="space-y-4">
      <Field label="اسم الفائض">
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="سفرة الصيف، سيارة جديدة…" />
      </Field>
      <Field label="الهدف" hint="اختياري. نعرض لك كم باقي توصل له">
        <AmountInput value={goal} onCommit={setGoal} nullable ariaLabel="الهدف" />
      </Field>
      {!pocket && ctx.manager && ctx.plan.members.length > 1 && (
        <Segmented
          value={personal ? "me" : "all"}
          onChange={(v) => setPersonal(v === "me")}
          options={[
            { value: "all", label: "مشترك للبيت" },
            { value: "me", label: "شخصي لي" },
          ]}
        />
      )}
      <Button
        size="lg"
        className="w-full"
        disabled={!name.trim()}
        onClick={async () => {
          const next: Pocket = pocket
            ? { ...pocket, name: name.trim(), goal }
            : {
                id: crypto.randomUUID(),
                householdId: ctx.plan.household.id,
                kind: "custom",
                name: name.trim(),
                goal,
                ownerId: personal ? ctx.meId : null,
                createdAt: new Date().toISOString(),
              };
          if (await ctx.savePocket(next, "حُفظ الفائض")) onDone();
        }}
      >
        حفظ
      </Button>
      {pocket && pocket.kind === "custom" && !hasMoves && (
        confirm ? (
          <Button variant="danger" className="w-full" onClick={async () => {
              if (await ctx.removePocket(pocket.id, "حُذف الفائض")) onDone();
            }}>
            تأكيد حذف الفائض
          </Button>
        ) : (
          <button className="w-full text-center text-xs font-semibold text-ink-500 hover:text-over-600" onClick={() => setConfirm(true)}>
            حذف الفائض
          </button>
        )
      )}
    </div>
  );
}
