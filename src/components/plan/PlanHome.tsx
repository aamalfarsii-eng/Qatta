"use client";

// ميزانية البيت: خطة الشهر، الجيوب والخزينة، العائلة، والسنة.
// الحفظ لكل سطر وحركة على حدة (متفائل: تظهر فوراً ثم تُحفظ، ولو فشل الحفظ نعيد التحميل).

import { pruneHouseholdMarks } from "@/lib/housekeeping";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { EventSummary, Profile } from "@/types/budget";
import type { Household, HouseholdMember, MoneyLine, MoneyMonth, MoneyTransfer, PlanBundle, Pocket } from "@/types/plan";
import type { StorageAdapter } from "@/lib/storage";
import { getPlanStore } from "@/lib/planStorage";
import { isManager, memberFor, monthTotals, planMonthKeys, roleOf, canEdit as canEditRole, isClosed } from "@/lib/plan";
import { addMonths, formatMonth, monthKeyOf } from "@/lib/monthly";
import { formatMoney } from "@/lib/format";
import { ArtMoonTides } from "../art/SeaArt";
import { Badge, Button, Card, EmptyState, Sheet, cx } from "../ui";
import { MonthBoard } from "./MonthBoard";
import { PocketsView } from "./PocketsView";
import { FamilyView } from "./FamilyView";
import { YearView } from "./YearView";
import { SettingsForm, SetupForm, type SetupResult } from "./PlanForms";
import { IconChip } from "../Icon";

export type PlanTab = "month" | "pockets" | "family" | "year";

/** ما تحتاجه شاشات الميزانية: البيانات والدور وعمليات الحفظ */
export interface PlanCtx {
  plan: PlanBundle;
  profile: Profile;
  me: HouseholdMember | null;
  /** معرّف الفرد الذي تُنسب له أسطري (فرد البيت المرتبط بحسابي) */
  meId: string;
  manager: boolean;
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
  const [loading, setLoading] = useState(true);
  const [households, setHouseholds] = useState<Household[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlanBundle | null>(null);
  const [monthKey, setMonthKey] = useState(() => monthKeyOf());
  const [tab, setTab] = useState<PlanTab>("month");
  const [setupOpen, setSetupOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [seen, setSeen] = useState<string>("");

  const load = useCallback(
    async (id: string, quiet = false) => {
      if (!quiet) setLoading(true);
      try {
        const p = await store.loadPlan(id);
        setPlan(p);
        if (p && typeof window !== "undefined") setSeen(window.localStorage.getItem(`qatta-plan-seen-${p.household.id}`) ?? "");
      } catch (e) {
        if (!quiet) notify(e instanceof Error ? e.message : "تعذّر تحميل الميزانية");
      } finally {
        if (!quiet) setLoading(false);
      }
    },
    [store, notify],
  );

  // أول تحميل: ميزانيات البيت التي أنا فيها
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const hs = await store.listHouseholds(profile);
        if (!alive) return;
        setHouseholds(hs);
        pruneHouseholdMarks(hs.map((h) => h.id));
        const saved = typeof window !== "undefined" ? window.localStorage.getItem("qatta-plan-active") : null;
        const pick = hs.find((h) => h.id === saved) ?? hs[0] ?? null;
        setActiveId(pick?.id ?? null);
        if (pick) await load(pick.id);
        else setLoading(false);
      } catch (e) {
        if (!alive) return;
        notify(e instanceof Error ? e.message : "تعذّر تحميل مصروف البيت");
        setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [store, profile, load, notify]);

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
          <EmptyState art={<ArtMoonTides />} title="مصروف البيت، شهراً بشهر">
            دخلك ومصاريفك الثابتة والمتغيرة، وكم تدّخر للطوارئ والاستثمار. وفي آخر الشهر يروح المتبقي للخزينة، وتشاركها عائلتك إذا حبيت.
          </EmptyState>
          <div className="px-5 pb-6">
            <Button size="lg" className="w-full" onClick={() => setSetupOpen(true)}>
              ابدأ خطة البيت
            </Button>
            <p className="mt-3 text-center text-xs text-ink-500">ثلاثة أسئلة سريعة، وتقدر تعدّل كل شيء بعدها.</p>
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
            ["pockets", "الجيوب"],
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

      {tab === "month" && <MonthBoard ctx={ctx} lastKnown={lastKnown} />}
      {tab === "pockets" && <PocketsView ctx={ctx} />}
      {tab === "family" && <FamilyView ctx={ctx} />}
      {tab === "year" && <YearView ctx={ctx} />}

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-2 text-xs">
        {manager && (
          <button className="font-semibold text-teal-700 underline underline-offset-4" onClick={() => setSettingsOpen(true)}>
            إعدادات البيت ونسب الادخار
          </button>
        )}
        {households.length > 1 && (
          <select
            aria-label="اختر ميزانية"
            className="rounded-lg bg-sand-100 px-2 py-1 text-xs"
            value={activeId ?? ""}
            onChange={(e) => {
              const id = e.target.value;
              window.localStorage.setItem("qatta-plan-active", id);
              setActiveId(id);
              void load(id);
            }}
          >
            {households.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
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
      </Sheet>
    </div>
  );
}
