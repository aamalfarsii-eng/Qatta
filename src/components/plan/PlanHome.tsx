"use client";

// ميزانية البيت: خطة الشهر، الجيوب والخزينة، العائلة، والسنة.
// الحفظ لكل سطر وحركة على حدة (متفائل: تظهر فوراً ثم تُحفظ، ولو فشل الحفظ نعيد التحميل).

import { PLAN_ADD_EVENT } from "./planEvents";
import { Mascot } from "@/components/art/Mascot";
import { pruneHouseholdMarks } from "@/lib/housekeeping";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { EventSummary, Profile } from "@/types/budget";
import type { Household, HouseholdMember, MoneyLine, MoneyMonth, MoneyTransfer, PlanBundle, Pocket } from "@/types/plan";
import type { StorageAdapter } from "@/lib/storage";
import { readPlanSnapshot, writePlanSnapshot } from "@/lib/planCache";
import { getPlanStore, type PlanStore } from "@/lib/planStorage";
import { isManager, memberFor, monthTotals, planMonthKeys, roleOf, canEdit as canEditRole, isClosed } from "@/lib/plan";
import { addMonths, formatMonth, monthKeyOf } from "@/lib/monthly";
import { formatMoney } from "@/lib/format";
import { Badge, Button, Card, EmptyState, Sheet, cx } from "../ui";
import { MonthBoard } from "./MonthBoard";
import { PocketsView } from "./PocketsView";
import { FamilyView } from "./FamilyView";
import { YearView } from "./YearView";
import { SettingsForm, SetupForm, type SetupResult } from "./PlanForms";
import { Icon, IconChip } from "../Icon";

export type PlanTab = "month" | "pockets" | "family" | "year";

/** ما تحتاجه شاشات الميزانية: البيانات والدور وعمليات الحفظ */
export interface PlanCtx {
  plan: PlanBundle;
  profile: Profile;
  me: HouseholdMember | null;
  /** معرّف الفرد الذي تُنسب له أسطري (فرد البيت المرتبط بحسابي) */
  meId: string;
  manager: boolean;
  /** البيانات جات من السحابة في هذي الفتحة (مو من النسخة السريعة) */
  fresh: boolean;
  canEdit: boolean;
  cur: string;
  monthKey: string;
  events: EventSummary[];
  storage: StorageAdapter;
  mode: "cloud" | "local";
  notify: (m: string) => void;
  nameOf: (memberId: string | null | undefined) => string;
  money: (v: number) => string;
  saveLines: (lines: MoneyLine[], ok?: string) => Promise<boolean>;
  /** حركات المصروف المتغير (null = غير متاحة بعد) */
  entries: Pick<PlanStore, "listEntries" | "addEntry" | "deleteEntry">;
  removeLines: (ids: string[], ok?: string) => Promise<boolean>;
  saveMonth: (m: MoneyMonth, ok?: string) => Promise<boolean>;
  saveTransfers: (ts: MoneyTransfer[], ok?: string) => Promise<boolean>;
  removeTransfers: (ids: string[], ok?: string) => Promise<boolean>;
  savePocket: (p: Pocket, ok?: string) => Promise<boolean>;
  removePocket: (id: string, ok?: string) => Promise<boolean>;
  saveMember: (m: HouseholdMember, ok?: string) => Promise<boolean>;
  removeMember: (id: string, ok?: string) => Promise<boolean>;
  saveHousehold: (h: Household, ok?: string) => Promise<boolean>;
  setTab: (t: PlanTab) => void;
  setMonthKey: (k: string) => void;
}

const upsertBy = <T,>(xs: T[], next: T[], key: (x: T) => string): T[] => {
  const ids = new Set(next.map(key));
  return [...xs.filter((x) => !ids.has(key(x))), ...next];
};

export function PlanHome({
  profile,
  events,
  storage,
  notify,
}: {
  profile: Profile;
  events: EventSummary[];
  storage: StorageAdapter;
  notify: (m: string) => void;
}) {
  const store = useMemo(() => getPlanStore(), []);
  // آخر نسخة محفوظة: تنعرض فوراً، والتحديث من السحابة يجي بهدوء بعدها
  const [snap] = useState(() => readPlanSnapshot(profile.id));
  const [loading, setLoading] = useState(!snap?.plan);
  const [fresh, setFresh] = useState(false);
  const [households, setHouseholds] = useState<Household[]>(() => snap?.households ?? []);
  const [activeId, setActiveId] = useState<string | null>(() => snap?.plan?.household.id ?? null);
  const [plan, setPlan] = useState<PlanBundle | null>(() => snap?.plan ?? null);
  const [monthKey, setMonthKey] = useState(() => monthKeyOf());
  const [tab, setTab] = useState<PlanTab>("month");
  const [addAsk, setAddAsk] = useState(0);
  useEffect(() => {
    const on = () => { setTab("month"); setAddAsk((n) => n + 1); };
    window.addEventListener(PLAN_ADD_EVENT, on);
    return () => window.removeEventListener(PLAN_ADD_EVENT, on);
  }, []);
  const [setupOpen, setSetupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [seen, setSeen] = useState<string>(() =>
    snap?.plan && typeof window !== "undefined" ? (window.localStorage.getItem(`qatta-plan-seen-${snap.plan.household.id}`) ?? "") : "",
  );

  const load = useCallback(
    async (id: string, quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const p = await store.loadPlan(id);
        setPlan(p);
        setFresh(true);
        if (p && typeof window !== "undefined") setSeen(window.localStorage.getItem(`qatta-plan-seen-${p.household.id}`) ?? "");
      } catch (e) {
        if (!quiet) notify(e instanceof Error ? e.message : "تعذّر تحميل الميزانية");
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [store, notify],
  );

  // أول تحميل: قائمة البيوت وخطة البيت المختار يطلبون مع بعض، مو واحد بعد الثاني
  useEffect(() => {
    let alive = true;
    const quiet = !!snap?.plan;
    (async () => {
      const saved = typeof window !== "undefined" ? window.localStorage.getItem("qatta-plan-active") : null;
      const early = saved ? store.loadPlan(saved).catch(() => null) : null;
      try {
        const hs = await store.listHouseholds(profile);
        if (!alive) return;
        setHouseholds(hs);
        pruneHouseholdMarks(hs.map((h) => h.id));
        const pick = hs.find((h) => h.id === saved) ?? hs[0] ?? null;
        setActiveId(pick?.id ?? null);
        if (!pick) {
          setPlan(null);
          setLoading(false);
          return;
        }
        const p = pick.id === saved && early ? await early : null;
        if (!alive) return;
        if (p) {
          setPlan(p);
          setFresh(true);
          setSeen(window.localStorage.getItem(`qatta-plan-seen-${p.household.id}`) ?? "");
          setLoading(false);
        } else await load(pick.id, quiet);
      } catch (e) {
        if (!alive) return;
        if (!quiet) notify(e instanceof Error ? e.message : "تعذّر تحميل مصروف البيت");
        setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, profile, load, notify]);

  // كل تغيير يتحفظ نسخة سريعة للفتحة الجاية
  useEffect(() => {
    if (!loading) writePlanSnapshot(profile.id, households, plan);
  }, [profile.id, households, plan, loading]);

  // حفظ متفائل: نحدّث الشاشة فوراً ثم نحفظ، ولو فشل نعيد التحميل من المصدر
  const mutate = useCallback(
    async (f: (p: PlanBundle) => PlanBundle, persist: () => Promise<void>, ok?: string): Promise<boolean> => {
      setPlan((p) => (p ? f(p) : p));
      try {
        await persist();
        if (ok) notify(ok);
        // السحابي: نحدّث السجل ومجاميع الأسطر الخاصة بهدوء
        if (store.mode === "cloud" && activeId) void load(activeId, true);
        return true;
      } catch (e) {
        notify(e instanceof Error ? e.message : "تعذّر الحفظ");
        if (activeId) void load(activeId, true);
        return false;
      }
    },
    [store, notify, load, activeId],
  );

  const switchTo = (id: string) => {
    window.localStorage.setItem("qatta-plan-active", id);
    setActiveId(id);
    setMonthKey(monthKeyOf());
    setTab("month");
    void load(id);
  };

  const resetHousehold = async (h: Household) => {
    try {
      await store.resetHousehold(h.id);
      const settings = { ...h.settings, closedYears: {}, lineDefaults: {} };
      await store.saveHousehold({ ...h, settings });
      setSettingsOpen(false);
      setMonthKey(monthKeyOf());
      await load(h.id);
      notify(`تصفّر ${h.name}، وبقى الأفراد وخانات الفائض`);
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذّر التصفير");
      void load(h.id, true);
    }
  };

  const deleteHousehold = async (h: Household) => {
    try {
      await store.deleteHousehold(h.id);
      const rest = households.filter((x) => x.id !== h.id);
      setHouseholds(rest);
      setSettingsOpen(false);
      notify(`انحذف ${h.name}`);
      if (rest[0]) switchTo(rest[0].id);
      else {
        window.localStorage.removeItem("qatta-plan-active");
        setActiveId(null);
        setPlan(null);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذّر الحذف");
    }
  };

  const createFromSetup = async (r: SetupResult) => {
    try {
      const id = await store.createHousehold(profile, { name: r.name, currency: r.currency, settings: { ...r.settings, setupDone: true } });
      const p = await store.loadPlan(id);
      if (!p) throw new Error("تعذّر فتح الميزانية الجديدة");
      const me = memberFor(p, profile);
      const meId = me?.id ?? p.members[0]?.id;
      const lines = r.lines(p, meId);
      await store.upsertLines(lines);
      for (const pocket of p.pockets) {
        if (pocket.kind === "emergency" && r.emergencyGoal > 0) await store.upsertPocket({ ...pocket, goal: r.emergencyGoal });
      }
      if (typeof window !== "undefined") window.localStorage.setItem("qatta-plan-active", id);
      setHouseholds((hs) => [...hs, p.household]);
      setActiveId(id);
      setSetupOpen(false);
      await load(id);
      setTab("month");
      notify("جاهزة: خطة الشهر بين يديك");
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذّر إنشاء الميزانية");
    }
  };

  if (loading) return <Card className="p-6 text-center text-sm text-ink-500">جارٍ تحميل مصروف البيت…</Card>;

  if (!plan) {
    return (
      <>
        <Card className="overflow-hidden">
          <EmptyState art={<Mascot mood="hello" size={150} className="mx-auto" />} title="مصروف البيت، شهراً بشهر">
            دخلك ومصاريفك الثابتة والمتغيرة، وكم تدّخر للطوارئ والاستثمار. وفي آخر الشهر يروح المتبقي للخزينة، وتشاركها عائلتك إذا حبيت.
          </EmptyState>
          <div className="px-5 pb-6">
            <Button size="lg" className="w-full" onClick={() => setSetupOpen(true)}>
              ابدأ خطة البيت
            </Button>
            <p className="mt-3 text-center text-xs text-ink-500">أسئلة سريعة، وتقدر تعدّل كل شيء بعدها.</p>
          </div>
        </Card>
        <Sheet open={setupOpen} onClose={() => setSetupOpen(false)} title="خطة البيت">
          <SetupForm profile={profile} onSubmit={createFromSetup} />
        </Sheet>
      </>
    );
  }

  const me = memberFor(plan, profile);
  const role = roleOf(plan, profile);
  const manager = isManager(role);
  const cur = plan.household.currency;
  const money = (v: number) => formatMoney(v, cur);
  const nameOf = (id: string | null | undefined) => plan.members.find((m) => m.id === id)?.displayName ?? "فرد سابق";
  const meId = me?.id ?? plan.members.find((m) => m.profileId === plan.household.ownerId)?.id ?? plan.members[0]?.id ?? "";

  const ctx: PlanCtx = {
    fresh,
    plan,
    profile,
    me,
    meId,
    manager,
    canEdit: canEditRole(role),
    cur,
    monthKey,
    events,
    storage,
    mode: store.mode,
    notify,
    nameOf,
    money,
    entries: store,
    saveLines: (lines, ok) => mutate((p) => ({ ...p, lines: upsertBy(p.lines, lines, (l) => l.id) }), () => store.upsertLines(lines), ok),
    removeLines: (ids, ok) => mutate((p) => ({ ...p, lines: p.lines.filter((l) => !ids.includes(l.id)) }), () => store.deleteLines(ids), ok),
    saveMonth: (m, ok) => mutate((p) => ({ ...p, months: upsertBy(p.months, [m], (x) => x.key) }), () => store.upsertMonth(m), ok),
    saveTransfers: (ts, ok) => mutate((p) => ({ ...p, transfers: upsertBy(p.transfers, ts, (t) => t.id) }), () => store.upsertTransfers(ts), ok),
    removeTransfers: (ids, ok) => mutate((p) => ({ ...p, transfers: p.transfers.filter((t) => !ids.includes(t.id)) }), () => store.deleteTransfers(ids), ok),
    savePocket: (x, ok) => mutate((p) => ({ ...p, pockets: upsertBy(p.pockets, [x], (y) => y.id) }), () => store.upsertPocket(x), ok),
    removePocket: (id, ok) => mutate((p) => ({ ...p, pockets: p.pockets.filter((x) => x.id !== id) }), () => store.deletePocket(id), ok),
    saveMember: (m, ok) => mutate((p) => ({ ...p, members: upsertBy(p.members, [m], (x) => x.id) }), () => store.upsertMember(m), ok),
    removeMember: (id, ok) => mutate((p) => ({ ...p, members: p.members.filter((m) => m.id !== id) }), () => store.removeMember(id), ok),
    saveHousehold: (h, ok) => mutate((p) => ({ ...p, household: h }), () => store.saveHousehold(h), ok),
    setTab,
    setMonthKey,
  };

  const t = monthTotals(plan, monthKey);
  const closed = isClosed(plan, monthKey);
  const keys = planMonthKeys(plan);
  const lastKnown = keys[keys.length - 1];
  const pool = t.income.actual + Math.max(0, t.prevCarry) + t.fromPockets;
  const spentPct = pool > 0 ? Math.min(100, (t.spent / pool) * 100) : 0;
  const plannedOut = t.fixed.planned + t.variable.planned + t.savingPlanned;

  // تنبيه: أحد أفراد البيت أقفل شهراً بعد آخر زيارة لي
  const news = plan.activity.find((a) => a.action === "close" && a.actorId !== profile.id && a.at > seen);
  const pending = manager ? plan.transfers.filter((x) => x.status === "requested").length : 0;
  const dismissNews = () => {
    const now = new Date().toISOString();
    window.localStorage.setItem(`qatta-plan-seen-${plan.household.id}`, now);
    setSeen(now);
  };

  return (
    <div className="space-y-4">
      <div className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-0.5" role="tablist" aria-label="البيوت">
        {households.map((h) => (
          <button
            key={h.id}
            role="tab"
            aria-selected={h.id === plan.household.id}
            onClick={() => h.id !== plan.household.id && switchTo(h.id)}
            className={cx(
              "press shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold transition",
              h.id === plan.household.id ? "bg-teal-900 text-white shadow-sm" : "bg-surface/70 text-ink-700 ring-1 ring-sand-200 hover:bg-surface",
            )}
          >
            {h.name}
          </button>
        ))}
        <button
          onClick={() => setSetupOpen(true)}
          className="press inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-teal-800 border border-dashed border-teal-600/40 hover:bg-teal-50"
        >
          <Icon name="plus" size={14} />
          بيت جديد
        </button>
      </div>

      {news && (
        <Card className="flex items-center gap-3 border-saffron-500/40 p-3">
          <IconChip name="moon" size={18} className="sm" />
          <p className="min-w-0 flex-1 text-sm">
            <b>{news.actorName || "مدير الميزانية"}</b> {news.summary}. شوف تحويلات الإقفال في الشهر نفسه.
          </p>
          <button className="text-xs font-semibold text-teal-700" onClick={dismissNews}>
            تم
          </button>
        </Card>
      )}

      {/* بطاقة الشهر: المبدّل والأرقام الأربعة */}
      <section className="hero-bg relative overflow-hidden rounded-[26px] px-5 pb-5 pt-4 text-white shadow-[0_18px_40px_-22px_rgb(var(--shade-rgb)/0.7)]">
        <svg aria-hidden viewBox="0 0 200 60" className="pointer-events-none absolute -bottom-2 left-0 h-16 w-full opacity-25" preserveAspectRatio="none">
          <path d="M0 40 C30 30 60 48 100 40 S170 30 200 38 V60 H0Z" fill="var(--color-sand-50)" />
        </svg>
        <div className="relative flex items-center justify-between gap-2">
          <button aria-label="الشهر السابق" className="press grid size-9 place-items-center rounded-full bg-white/10 text-lg hover:bg-white/20" onClick={() => setMonthKey(addMonths(monthKey, -1))}>
            ›
          </button>
          <div className="text-center">
            <p className="font-display text-2xl font-bold leading-tight">{formatMonth(monthKey)}</p>
            <p className="mt-0.5 text-xs text-white/70">{closed ? "شهر مقفل" : monthKey === monthKeyOf() ? "الشهر الحالي" : "شهر مفتوح"}</p>
          </div>
          <button aria-label="الشهر التالي" className="press grid size-9 place-items-center rounded-full bg-white/10 text-lg hover:bg-white/20" onClick={() => setMonthKey(addMonths(monthKey, 1))}>
            ‹
          </button>
        </div>
        <div className="relative mt-4 text-center">
          <p className="text-xs text-white/70">{closed ? "أُقفل والمتبقي توزّع" : "المتبقي الآن"}</p>
          <p className={cx("num mt-0.5 font-display text-4xl font-bold", t.remaining < 0 && "text-[#ffb3a3]")}>{money(t.remaining)}</p>
          {!closed && t.income.actual <= 0 && t.income.planned > 0 && (
            <p className="mt-1 text-xs text-white/80">
              المتوقع بعد وصول الدخل <span className="num font-bold">{money(t.remaining + t.income.planned)}</span> · سجّل وصول الراتب من «الدخل»
            </p>
          )}
          <div className="mx-auto mt-3 h-1.5 max-w-xs overflow-hidden rounded-full bg-white/15">
            <div className="bar-fill h-full rounded-full bg-saffron-500" style={{ width: `${spentPct}%` }} />
          </div>
        </div>
        <dl className="relative mt-4 grid grid-cols-3 gap-2 text-center">
          {[
            ["الدخل", t.income.actual > 0 ? t.income.actual : t.income.planned, t.income.actual > 0 ? "وصل" : "متوقع"],
            ["المخطط", plannedOut, "مصاريف وادخار"],
            ["المصروف", t.spent, "حتى الآن"],
          ].map(([label, v, hint]) => (
            <div key={label as string} className="rounded-2xl bg-white/[0.08] px-2 py-2.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]">
              <dt className="text-xs text-white/70">{label}</dt>
              <dd className="num mt-0.5 text-sm font-bold">{money(v as number)}</dd>
              <dd className="text-2xs text-white/55">{hint}</dd>
            </div>
          ))}
        </dl>
        {t.prevCarry !== 0 && (
          <p className="relative mt-3 text-center text-xs text-white/75">
            {t.prevCarry > 0 ? "فيه فائض مرحّل من الشهر اللي قبل: " : "فيه عجز مرحّل من الشهر اللي قبل: "}
            <span className="num font-bold">{money(Math.abs(t.prevCarry))}</span>
          </p>
        )}
      </section>

      {pending > 0 && tab !== "pockets" && (
        <button onClick={() => setTab("pockets")} className="press flex w-full items-center justify-between rounded-2xl bg-saffron-100 px-4 py-3 text-sm font-semibold text-saffron-800">
          <span>{pending === 1 ? "طلب سحب ينتظر موافقتك" : `${pending} طلبات سحب تنتظر موافقتك`}</span>
          <span aria-hidden>←</span>
        </button>
      )}

      <nav aria-label="أقسام مصروف البيت" className="glass flex rounded-2xl p-1">
        {(
          [
            ["month", "الشهر"],
            ["pockets", "الفائض"],
            ["family", "العائلة"],
            ["year", "السنة"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
            className={cx("press flex-1 rounded-xl py-2 text-sm font-semibold transition", tab === k ? "bg-teal-900 text-white shadow-sm" : "text-ink-500 hover:text-ink-900")}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === "month" && <MonthBoard ctx={ctx} lastKnown={lastKnown} addAsk={addAsk} />}
      {tab === "pockets" && <PocketsView ctx={ctx} />}
      {tab === "family" && <FamilyView ctx={ctx} />}
      {tab === "year" && <YearView ctx={ctx} />}

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-2 text-xs">
        {manager && (
          <button className="font-semibold text-teal-700 underline underline-offset-4" onClick={() => setSettingsOpen(true)}>
            إعدادات البيت، التصفير والحذف
          </button>
        )}
        {!manager && <Badge tone="teal">{role === "viewer" ? "تشاهد الخطة فقط" : "عضو في ميزانية " + plan.household.name}</Badge>}
      </div>

      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title="إعدادات البيت">
        <SettingsForm
          household={plan.household}
          money={money}
          onSubmit={async (h) => {
            if (await ctx.saveHousehold(h, "حُفظت الإعدادات")) setSettingsOpen(false);
          }}
        />
        <HouseDanger
          household={plan.household}
          isOwner={plan.household.ownerId === profile.id}
          onReset={() => resetHousehold(plan.household)}
          onDelete={() => deleteHousehold(plan.household)}
        />
      </Sheet>
      <Sheet open={setupOpen} onClose={() => setSetupOpen(false)} title="بيت جديد">
        <SetupForm profile={profile} onSubmit={createFromSetup} />
      </Sheet>
    </div>
  );
}

/** تصفير البيت أو حذفه: كل واحد يحتاج ضغطة تأكيد ثانية */
function HouseDanger({ household, isOwner, onReset, onDelete }: { household: Household; isOwner: boolean; onReset: () => Promise<void>; onDelete: () => Promise<void> }) {
  const [ask, setAsk] = useState<"reset" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } finally {
      setBusy(false);
      setAsk(null);
    }
  };
  return (
    <div className="mt-6 space-y-3 border-t border-sand-200 pt-5">
      {ask ? (
        <div className="space-y-3 rounded-2xl bg-over-50 p-4">
          <p className="text-sm font-semibold text-over-600">
            {ask === "reset" ? `متأكد تصفّر ${household.name}؟` : `متأكد تحذف ${household.name} كامل؟`}
          </p>
          <p className="text-xs text-ink-700">
            {ask === "reset"
              ? "ينمسح كل الدخل والمصاريف والشهور وحركات الفائض، ويبقى الأفراد وأسماء خانات الفائض والإعدادات. ما ينرجع."
              : "ينحذف البيت بكل شهوره وأفراده وفائضه، ويختفي عند كل اللي مشاركينك فيه. ما ينرجع."}
          </p>
          <div className="flex gap-2">
            <Button variant="danger" className="flex-1" disabled={busy} onClick={() => run(ask === "reset" ? onReset : onDelete)}>
              {busy ? "…" : ask === "reset" ? "صفّر البيت" : "احذف البيت"}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setAsk(null)}>
              تراجع
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button variant="ghost" className="flex-1" onClick={() => setAsk("reset")}>
            تصفير البيت
          </Button>
          {isOwner && (
            <Button variant="ghost" className="flex-1 !text-over-600" onClick={() => setAsk("delete")}>
              حذف البيت
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
