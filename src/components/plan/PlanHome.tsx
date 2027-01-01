"use client";

// ميزانية البيت: خطة الشهر، الجيوب والخزينة، العائلة، والسنة.
// الحفظ لكل سطر وحركة على حدة (متفائل: تظهر فوراً ثم تُحفظ، ولو فشل الحفظ نعيد التحميل).

import { PLAN_ADD_EVENT, takePlanAdd } from "./planEvents";
import { Mascot } from "@/components/art/Mascot";
import { pruneHouseholdMarks } from "@/lib/housekeeping";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EventSummary, Profile } from "@/types/budget";
import type { Household, HouseholdMember, MoneyLine, MoneyMonth, MoneyTransfer, PlanBundle, Pocket } from "@/types/plan";
import type { StorageAdapter } from "@/lib/storage";
import { expirePlan, markPlanServed, planServedRecently, planWarming, readPlanSnapshot, writePlanSnapshot } from "@/lib/planCache";
import { getDemoPlanStore, getPlanStore, seedDemoPlan, type PlanStore } from "@/lib/planStorage";
import { isManager, memberFor, monthTotals, planMonthKeys, roleOf, canEdit as canEditRole, isClosed } from "@/lib/plan";
import { activityText, addMonths, formatMonth, monthKeyOf } from "@/lib/monthly";
import { formatAmount, formatMoney } from "@/lib/format";
import { Badge, Button, Card, EmptyState, Sheet, cx } from "../ui";
import { SubTabs, type Tile } from "../Scene";
import { MonthBoard } from "./MonthBoard";
import { MonthDial } from "./MonthDial";
import { PocketsView } from "./PocketsView";
import { FamilyView } from "./FamilyView";
import { YearView } from "./YearView";
import { canSpend, tellSpent } from "@/lib/points";
import { SettingsForm, SetupForm, type SetupResult } from "./PlanForms";
import { Icon, IconChip } from "../Icon";

/** مربعات الرأس: الدخل ناقص المصروف ناقص الادخار = الرقم اللي في المشهد */
const AHEAD_TILES = ["الدخل", "صرفت", "ادخرت"];
const PLAN_TABS = [
  { key: "month" as const, label: "الشهر", icon: "moon" as const },
  { key: "pockets" as const, label: "الفائض", icon: "coins" as const },
  { key: "family" as const, label: "العائلة", icon: "users" as const },
  { key: "year" as const, label: "السنة", icon: "chart" as const },
];

/** أيام الشهر وما مضى منه حتى اليوم */
function monthDays(key: string): { days: number; today: number; current: boolean } {
  const [y, m] = key.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const now = monthKeyOf();
  return { days, today: key === now ? new Date().getDate() : key < now ? days : 0, current: key === now };
}

/** نفس شكل الشهر قبل وصول بياناته */
function BlankMonth({ monthKey, value }: { monthKey: string; value: string }) {
  return (
    <>
      <SubTabs label="أقسام مصروف البيت" tabs={PLAN_TABS} value="month" onChange={() => undefined} />
      <MonthDial of="wait" title={formatMonth(monthKey)} label="المتبقي الآن" value={value} pct={50} days={monthDays(monthKey).days} today={monthDays(monthKey).today} tiles={AHEAD_TILES.map((label) => ({ label, value }))} />
    </>
  );
}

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
  /** يعيد قراءة الخطة من المصدر قبل حفظ يعتمد على رصيد أو حالة شهر. null = تعذّرت القراءة (وينبّه المستخدم) */
  reread: () => Promise<PlanBundle | null>;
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
  demo = false,
}: {
  profile: Profile;
  events: EventSummary[];
  storage: StorageAdapter;
  notify: (m: string) => void;
  /** التجربة قبل التسجيل: بيت نموذجي محلي */
  demo?: boolean;
}) {
  const store = useMemo(() => (demo ? getDemoPlanStore() : getPlanStore()), [demo]);
  // آخر نسخة محفوظة: تنعرض فوراً، والتحديث من السحابة يجي بهدوء بعدها
  const [snap] = useState(() => readPlanSnapshot(profile.id));
  const [loading, setLoading] = useState(!snap?.plan);
  const [fresh, setFresh] = useState(false);
  // تعذّر التحديث: المعروض آخر نسخة محفوظة
  const [stale, setStale] = useState(false);
  // عمليات الحفظ: نسخة الخادم التي طُلبت قبل تعديل أحدث لا تُعرض فوقه، وإلا اختفى التعديل ثم رجع
  const edits = useRef(0);
  const saving = useRef(0);
  const later = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [households, setHouseholds] = useState<Household[]>(() => snap?.households ?? []);
  const [activeId, setActiveId] = useState<string | null>(() => snap?.plan?.household.id ?? null);
  const [plan, setPlan] = useState<PlanBundle | null>(() => snap?.plan ?? null);
  const [monthKey, setMonthKey] = useState(() => monthKeyOf());
  const [tab, setTab] = useState<PlanTab>("month");
  const [choosing, setChoosing] = useState(false);
  // زر الإقفال في بطاقة القمر يفتح نفس نموذج الإقفال أسفل الشهر
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    const on = () => { takePlanAdd(); setTab("month"); setChoosing(true); };
    window.addEventListener(PLAN_ADD_EVENT, on);
    if (takePlanAdd()) on();
    return () => window.removeEventListener(PLAN_ADD_EVENT, on);
  }, []);
  const [housesOpen, setHousesOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [seen, setSeen] = useState<string>(() =>
    snap?.plan && typeof window !== "undefined" ? (window.localStorage.getItem(`qatta-plan-seen-${snap.plan.household.id}`) ?? "") : "",
  );

  const load = useCallback(
    async (id: string, quiet = false) => {
      if (!quiet) setLoading(true);
      const before = edits.current;
      try {
        const p = await store.loadPlan(id);
        // عدّل المستخدم أثناء التحميل: تحديث آخر يأتي بعد حفظ التعديل
        if (quiet && (before !== edits.current || saving.current > 0)) return;
        setPlan(p);
        setFresh(true);
        setStale(false);
        markPlanServed(profile.id, p?.household.id ?? null);
        if (p && typeof window !== "undefined") setSeen(window.localStorage.getItem(`qatta-plan-seen-${p.household.id}`) ?? "");
      } catch (e) {
        setStale(true);
        if (!quiet) notify(e instanceof Error ? e.message : "تعذّر تحميل الميزانية");
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [store, notify, profile.id],
  );

  /** تحديث هادئ واحد بعد آخر حفظ، بدل تحديث كامل بعد كل حفظ */
  const refreshSoon = useCallback(
    (id: string) => {
      if (later.current) clearTimeout(later.current);
      later.current = setTimeout(() => {
        later.current = null;
        if (!saving.current) void load(id, true);
      }, 700);
    },
    [load],
  );
  useEffect(() => () => { if (later.current) clearTimeout(later.current); }, []);

  // أول تحميل: قائمة البيوت وخطة البيت المختار يطلبون مع بعض، مو واحد بعد الثاني
  useEffect(() => {
    let alive = true;
    const quiet = !!snap?.plan;
    (async () => {
      const saved = typeof window !== "undefined" ? window.localStorage.getItem("qatta-plan-active") : null;
      // التحميل المسبق يجلب نفس البيانات: ننتظره إن كان جاريًا، ونكتفي به إن انتهى قبل ثوانٍ
      await planWarming(profile.id);
      if (!alive) return;
      const warm = readPlanSnapshot(profile.id);
      if (warm && planServedRecently(profile.id, warm.plan?.household.id ?? null)) {
        if (edits.current) return;
        setHouseholds(warm.households);
        setActiveId(warm.plan?.household.id ?? null);
        setPlan(warm.plan);
        if (warm.plan) setSeen(window.localStorage.getItem(`qatta-plan-seen-${warm.plan.household.id}`) ?? "");
        setFresh(true);
        setLoading(false);
        return;
      }
      const before = edits.current;
      const early = saved ? store.loadPlan(saved).catch(() => null) : null;
      try {
        if (demo) await seedDemoPlan(profile, monthKeyOf(), "بيت التجربة");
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
        if (p && before !== edits.current) {
          refreshSoon(p.household.id);
        } else if (p) {
          setPlan(p);
          setFresh(true);
          setStale(false);
          markPlanServed(profile.id, p.household.id);
          setSeen(window.localStorage.getItem(`qatta-plan-seen-${p.household.id}`) ?? "");
          setLoading(false);
        } else await load(pick.id, quiet);
      } catch (e) {
        if (!alive) return;
        setStale(true);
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
      edits.current += 1;
      saving.current += 1;
      expirePlan();
      setPlan((p) => (p ? f(p) : p));
      let saved = false;
      try {
        await persist();
        saved = true;
        if (ok) notify(ok);
      } catch (e) {
        notify(e instanceof Error ? e.message : "تعذّر الحفظ");
      } finally {
        saving.current -= 1;
      }
      // نجح: نحدّث السجل ومجاميع الأسطر الخاصة بهدوء (السحابي). فشل: نرجع لنسخة المصدر
      if (activeId && (!saved || store.mode === "cloud")) refreshSoon(activeId);
      return saved;
    },
    [store, notify, refreshSoon, activeId],
  );

  const reread = useCallback(async (): Promise<PlanBundle | null> => {
    try {
      const p = activeId ? await store.loadPlan(activeId) : null;
      if (!p) throw new Error("empty");
      setPlan(p);
      setFresh(true);
      return p;
    } catch {
      notify("تعذّر التأكد من آخر رصيد، فما حفظنا الحركة. تحقق من الاتصال وأعد المحاولة.");
      return null;
    }
  }, [store, notify, activeId]);

  const switchTo = (id: string) => {
    window.localStorage.setItem("qatta-plan-active", id);
    // تحديث هادئ للبيت السابق لا يُعرض فوق البيت الجديد
    if (later.current) clearTimeout(later.current);
    edits.current += 1;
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
    if (!(await canSpend("home"))) return;
    try {
      const id = await store.createHousehold(profile, { name: r.name, currency: r.currency, settings: { ...r.settings, setupDone: true } });
      void tellSpent();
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

  if (loading)
    return (
      <>
        <BlankMonth monthKey={monthKey} value="…" />
        <Card className="p-6 text-center text-sm text-ink-500">جارٍ تحميل مصروف البيت…</Card>
      </>
    );

  if (!plan) {
    return (
      <>
        <BlankMonth monthKey={monthKey} value="—" />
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
    reread,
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
  // الشهر المفتوح يُحسب لآخره: دخل متوقع ما وصل (مثل الراتب قبل موعده) يُضاف، والتزام ثابت ما انخصم يُطرح،
  // وكلاهما مكتوب في سطر الحساب، عشان ما يطلع عجز وهمي أول الشهر ولا باقي منفوخ قبل الفواتير
  const pendingOf = (kind: "income" | "fixed") => closed ? 0 : Math.round(plan.lines.filter((l) => l.monthKey === monthKey && l.kind === kind && l.actual == null).reduce((a, l) => a + l.planned, 0) * 100) / 100;
  const incoming = pendingOf("income");
  const dueFixed = pendingOf("fixed");
  const expecting = incoming > 0;
  const projecting = incoming > 0 || dueFixed > 0;
  const left = Math.round((t.remaining + incoming - dueFixed) * 100) / 100;
  const pool = t.income.actual + incoming + Math.max(0, t.prevCarry) + t.fromPockets;
  const spentPct = pool > 0 ? Math.min(100, (t.spent / pool) * 100) : 0;
  const md = monthDays(monthKey);
  // الشهر المقفل لا قادم فيه، فتظهر حصيلته
  const tiles: Tile[] = closed
    ? [{ label: "الدخل", value: formatAmount(t.income.actual, cur) }, { label: "المصروف", value: formatAmount(t.spent, cur) }, { label: "إلى الخزينة", value: formatAmount(t.toPockets, cur) }]
    : [{ label: expecting ? "الدخل مع المتوقع" : AHEAD_TILES[0], value: formatAmount(t.income.actual + incoming, cur) }, { label: AHEAD_TILES[1], value: formatAmount(t.spent, cur) }, { label: AHEAD_TILES[2], value: formatAmount(t.toPockets, cur) }];

  // تنبيه: أحد أفراد البيت أقفل شهراً بعد آخر زيارة لي
  const news = plan.activity.find((a) => a.action === "close" && a.actorId !== profile.id && a.at > seen);
  const pending = manager ? plan.transfers.filter((x) => x.status === "requested").length : 0;
  const dismissNews = () => {
    const now = new Date().toISOString();
    window.localStorage.setItem(`qatta-plan-seen-${plan.household.id}`, now);
    setSeen(now);
  };

  return (
    <div className="space-y-3">
      <SubTabs label="أقسام مصروف البيت" tabs={PLAN_TABS} value={tab} onChange={setTab} />
      <MonthDial
        of={plan.household.id + monthKey}
        title={formatMonth(monthKey)}
        house={
          <button type="button" onClick={() => setHousesOpen(true)} aria-haspopup="dialog" className="scene-open month-house press">
            <span translate="no" className="truncate">{plan.household.name}</span>
            <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="m6 9 6 6 6-6" /></svg>
          </button>
        }
        label={store.mode === "cloud" && !fresh ? (stale ? "المتبقي · آخر نسخة محفوظة" : "المتبقي · جارٍ التحديث") : closed ? "أُقفل والمتبقي توزّع" : left < 0 ? (projecting ? "متوقع ينقصك آخر الشهر" : "صرفت أكثر من دخلك بـ") : projecting ? "المتوقع يبقى لك آخر الشهر" : "الباقي من دخل الشهر"}
        value={money(Math.abs(left))}
        over={left < 0}
        pct={spentPct}
        days={md.days}
        today={md.today}
        tiles={tiles}
        onPrev={() => setMonthKey(addMonths(monthKey, -1))}
        onNext={() => setMonthKey(addMonths(monthKey, 1))}
        caption={
          <>
            {closed ? <span>شهر مقفل</span> : md.current ? <span>{`اليوم ${md.today} من ${md.days}`}</span> : null}
            {manager && !closed && <button type="button" onClick={() => setClosing(true)} className="month-close press">إقفال وتسوية الشهر</button>}
          </>
        }
      />
      {/* سطر الحساب: الدخل ناقص المصروف والادخار = الباقي، واتجاه المصروف عن الشهر الماضي */}
      <MonthMath now={t} prev={monthTotals(plan, addMonths(monthKey, -1))} left={left} pending={incoming} due={dueFixed} money={money} />
      {news && (
        <Card className="flex items-center gap-3 border-saffron-500/40 p-3">
          <IconChip name="moon" size={18} className="sm" />
          <p className="min-w-0 flex-1 text-sm">
            <b>{news.actorName || "مدير الميزانية"}</b> {activityText(news.summary)}. شوف تحويلات الإقفال في الشهر نفسه.
          </p>
          <button className="text-xs font-semibold text-teal-700" onClick={dismissNews}>
            تم
          </button>
        </Card>
      )}

      {pending > 0 && tab !== "pockets" && (
        <button onClick={() => setTab("pockets")} className="press flex w-full items-center justify-between rounded-2xl bg-saffron-100 px-4 py-3 text-sm font-semibold text-saffron-800">
          <span>{pending === 1 ? "طلب سحب ينتظر موافقتك" : `${pending} طلبات سحب تنتظر موافقتك`}</span>
          <span aria-hidden className="ltr:-scale-x-100">←</span>
        </button>
      )}

      {!closed && t.income.actual <= 0 && t.income.planned > 0 && (
        <p className="px-1 text-xs text-ink-500">
          المتوقع بعد وصول الدخل <span className="num font-bold text-ink-900">{money(t.remaining + t.income.planned)}</span> · سجّل وصول الراتب من «الدخل»
        </p>
      )}
      {t.prevCarry !== 0 && (
        <p className="px-1 text-xs text-ink-500">
          {t.prevCarry > 0 ? "فيه فائض مرحّل من الشهر اللي قبل: " : "فيه عجز مرحّل من الشهر اللي قبل: "}
          <span className="num font-bold text-ink-900">{money(Math.abs(t.prevCarry))}</span>
        </p>
      )}

      {tab === "month" && <MonthBoard ctx={ctx} lastKnown={lastKnown} choosing={choosing} setChoosing={setChoosing} closing={closing} setClosing={setClosing} />}
      {tab === "pockets" && <PocketsView ctx={ctx} />}
      {tab === "family" && <FamilyView ctx={ctx} />}
      {tab === "year" && <YearView ctx={ctx} />}

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-2 text-xs">
        {manager && (
          <button className="min-h-10 px-2 font-semibold text-teal-700 underline underline-offset-4" onClick={() => setSettingsOpen(true)}>
            إعدادات البيت، التصفير والحذف
          </button>
        )}
        {!manager && <Badge tone="teal">{role === "viewer" ? "تشاهد الخطة فقط" : "عضو في ميزانية " + plan.household.name}</Badge>}
      </div>

      <Sheet open={housesOpen} onClose={() => setHousesOpen(false)} title="البيوت">
        <div className="space-y-2">
          {households.map((h) => (
            <button key={h.id} type="button" aria-current={h.id === plan.household.id ? "true" : undefined} onClick={() => { setHousesOpen(false); if (h.id !== plan.household.id) switchTo(h.id); }} className={cx("press flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-start font-semibold", h.id === plan.household.id ? "bg-teal-900 text-white" : "bg-sand-100 text-ink-900 hover:bg-sand-200")}>
              <span translate="no" className="min-w-0 truncate">{h.name}</span>
              {h.id === plan.household.id && <Icon name="check" size={18} />}
            </button>
          ))}
          <Button variant="secondary" className="w-full" onClick={() => { setHousesOpen(false); setSetupOpen(true); }}>
            <Icon name="plus" size={16} /> بيت جديد
          </Button>
        </div>
      </Sheet>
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

/** الدخل والمصروف لهذا الشهر، ونسبة التغير عن الشهر الماضي. النص يشرح الاتجاه ولا يعتمد على اللون وحده */
/** سطر الحساب تحت الرأس: من وين جا الرقم الكبير، بالجمع والطرح، ومقارنة المصروف بالشهر الماضي */
function MonthMath({ now, prev, left, pending, due, money }: { now: ReturnType<typeof monthTotals>; prev: ReturnType<typeof monthTotals>; left: number; pending: number; due: number; money: (n: number) => string }) {
  const parts = ([
    { sign: "+", label: "متوقع يوصل", value: pending },
    { sign: "−", label: "صرفت", value: now.spent },
    { sign: "−", label: "ثابت باقي تدفعه", value: due },
    { sign: "−", label: "ادخرت", value: now.toPockets },
    { sign: "+", label: "من الشهر الماضي", value: now.carryIn },
    { sign: "+", label: "من الخزينة", value: now.fromPockets },
    { sign: "−", label: "للشهر الجاي", value: now.carryOut },
    { sign: "−", label: "للمصاريف المشتركة", value: now.toEvents },
  ] as { sign: "+" | "−"; label: string; value: number }[]).filter((p) => p.value > 0.004 || p.label === "صرفت");
  const delta = prev.spent > 0.004 ? Math.round(((now.spent - prev.spent) / prev.spent) * 100) : null;
  return (
    <div className="month-math">
      <p>
        <span>{pending > 0 ? "وصلك" : "الدخل"} <b className="num">{money(now.income.actual)}</b></span>
        {parts.map((p) => <span key={p.label}> {p.sign} {p.label} <b className="num">{money(p.value)}</b></span>)}
        <span> = {left < 0 ? (pending > 0 || due > 0 ? "متوقع ينقصك" : "عجز") : pending > 0 || due > 0 ? "متوقع يبقى" : "باقي"} <b className={cx("num", left < 0 && "text-over-600")}>{money(Math.abs(left))}</b></span>
      </p>
      {delta != null && delta !== 0 && (
        <p className="trend" data-bad={delta > 0 || undefined}>
          <span aria-hidden>{delta > 0 ? "▲" : "▼"}</span> <span>صرفك</span> <span className="num">{Math.abs(delta)}٪</span> <span>{delta > 0 ? "أعلى من الشهر الماضي" : "أقل من الشهر الماضي"}</span>
        </p>
      )}
    </div>
  );
}
