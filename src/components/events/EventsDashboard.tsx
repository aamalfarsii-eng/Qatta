"use client";
import { ask, tell, askText } from "@/lib/dialog";

import dynamic from "next/dynamic";
import { LightLogo } from "@/components/brand/LightLogo";
import { useEffect, useState, type ClipboardEvent, type CSSProperties, type ReactNode } from "react";
import type { EventBundle, EventSummary, EventType, Profile } from "@/types/budget";
import { EVENT_TYPE_ICONS, EVENT_TYPE_LABELS, SUPPORTED_CURRENCIES } from "@/types/budget";
import type { NewEventInput } from "@/lib/factory";
import { ChangePasswordForm } from "../auth/ChangePassword";
import { RecoveryEmail } from "../auth/EmailRecovery";
import type { EmailRecovery } from "@/lib/emailRecovery";
import { ThemePicker } from "../theme/ThemePicker";
import { BiometricSettings } from "../auth/BiometricSettings";
import { INTRO_EVENT } from "../native/IntroTour";
import { QUICK_SPLIT_EVENT } from "../native/QuickSplit";
import { SCAN_EVENT } from "../native/QrScanner";
import { formatAmount, formatDate, formatMoney, parseAmountInput } from "@/lib/format";
import { homeCountry, formatPhoneDisplay, isValidPhone, normalizePhone } from "@/lib/phone";
import { STUCK_PICK, contactsSupported, isNativeApp, parsePastedPeople, pickContacts, pickProblem, picksInPage, type PickedContact } from "@/lib/contacts";
import { Mascot, MascotLoader } from "../art/Mascot";
import { focusFigure, runningFigure, focusIndex, whenLabel } from "@/lib/heroStats";
import { Badge, Button, canAutoFocus, Card, EmptyState, Field, Segmented, Select, Sheet, TextInput, cx, DeleteIcon } from "../ui";
import { isoLocal } from "@/lib/quickDates";
import { finishedByItself, isFinished } from "@/lib/finished";
import { listTabOf, openingTab, type ListTab } from "@/lib/listTabs";
import { NotificationsBell } from "../talk/NotificationsBell";
import type { TalkFocus } from "@/lib/talkCore";
import { FeedbackForm } from "../talk/FeedbackForm";
import { Glyph, Icon, IconChip } from "../Icon";
import { GlassTabs } from "../GlassTabs";
import { NavBar } from "../NavBar";
import { reducedMotion } from "../motion";
import { AddChooser } from "./AddChooser";
import { EventDeck, useDetails } from "./EventDeck";
import { startQuickAdd, type QuickStart } from "@/lib/quickAdd";
import { Chevron, FocusCard, HeaderSlot, SeaCard, SubTabs, type Stage } from "../FocusCard";
import { phaseProgress } from "@/lib/project";
import { toLatinDigits } from "@/lib/phone";
import type { OtpAuth } from "@/lib/storage";
import { SmsCode } from "../auth/SmsCode";
import { smsLoginEnabled } from "@/lib/smsFlag";
import { alertsByEvent, contractWarranties, dashboardAlerts, warrantyAlerts, WARRANTY_WINDOW_DAYS, type Alert, type ContractWarranty, type WarrantyAlert } from "@/lib/alerts";
import { isFresh } from "@/lib/eventsCache";
import { homeCurrency } from "@/lib/homeCurrency";
import { getStorage } from "@/lib/storage";
import { LEGACY_LOCAL_KEY, legacyExport, legacySummary, type LegacySummary } from "@/lib/legacyLocal";
import { LangSwitch } from "../LangSwitch";
import { disablePush, enablePush, plainNotification, pushState, reportPush, testPush, type PushState } from "@/lib/push";
import { nativePush } from "@/lib/nativePush";
import { getSupabase } from "@/lib/supabase";
import { getLang, langHeaders, t as tr } from "@/lib/i18n";
import { pushWidget } from "@/lib/widget";
import { PLAN_ADD_EVENT } from "@/components/plan/planEvents";
import { InsightsPanel } from "../insights/InsightsPanel";
import { ALERT_KINDS, readAlertPrefs, writeAlertPrefs, type AlertPrefs } from "@/lib/alertPrefs";

// لون حافة الكرت حسب النوع، مثل كتب AllinLingo
const SPINE: Record<EventType, string> = {
  trip: "var(--type-trip, var(--color-saffron-500))",
  party: "var(--gold)",
  birthday: "var(--type-birthday, var(--color-saffron-500))",
  occasion: "var(--color-teal-700)",
  project: "var(--color-teal-600)",
  monthly: "var(--gold)",
};


export type DashboardSection = "events" | "projects" | "home";

export function EventsDashboard({ openBills,
  profile,
  section,
  onSectionChange,
  events,
  loading,
  failed = false,
  updating,
  onRetry,
  mode,
  onOpen,
  onRestore,
  openProjectBills,
  onDeleteEvent,
  onCreate,onDuplicate,
  onSignOut,
  isAdmin = false,
  onChangePassword,
  otp,
  recovery,
  onPasswordChanged,
  onRename,
  onExport,
  onDeleteAccount,
  home,
  projectsTop,
  loadBundle,
}: {
  /** تحميل حدث كامل (للتحليل الذكي) */
  loadBundle?: (id: string) => Promise<EventBundle | null>;
  openBills:()=>void;
  profile: Profile;
  section: DashboardSection;
  onSectionChange: (section: DashboardSection) => void;
  /** ميزانية البيت (تُعرض في قسمها) */
  home?: ReactNode;
  /** أعلى قسم المشاريع (مهامي) */
  projectsTop?: ReactNode;
  events: EventSummary[];
  loading: boolean;
  /** تعذّر التحميل ولا نسخة محفوظة: نقول ذلك بدل «لا توجد أحداث» */
  failed?: boolean;
  /** المعروض آخر نسخة محفوظة: تُحدَّث الآن، أو تعذّر تحديثها */
  updating?: "now" | "failed";
  onRetry?: () => void;
  mode: "cloud" | "local";
  onOpen: (id: string, focus?: TalkFocus) => void;
  /** إرجاع ما أُخفي قديمًا إلى الحالية (للمالك) */
  onRestore?: (id: string) => void;
  /** يفتح المشروع على قسم فواتيره */
  openProjectBills?: (id: string) => void;
  /** حذف نهائي من القائمة (للمالك) */
  onDeleteEvent?: (id: string) => void;
  onDuplicate?:(id:string,name:string)=>Promise<void>;
  onCreate: (input: NewEventInput) => void;
  onSignOut: () => void;
  isAdmin?: boolean;
  onChangePassword: (current: string, next: string) => Promise<void>;
  /** الدخول برسالة: ربط الرقم بالحساب الحالي */
  otp?: OtpAuth;
  /** بريد استعادة الرمز السري */
  recovery?: EmailRecovery;
  onPasswordChanged?: () => void;
  onRename: (name: string) => Promise<void>;
  /** تنزيل نسخة JSON من كل الأحداث والمشاريع التي يراها المستخدم */
  onExport?: () => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
}) {
  const projects = section === "projects";
  const isHome = section === "home";
  // في «الشهري» قسمان: مصروف البيت، والصناديق المشتركة (القطة الشهرية سابقاً)
  const [monthlyTab, setMonthlyTab] = useState<MonthlyTab>(() => {
    if (typeof window === "undefined") return "house";
    return window.localStorage.getItem("qatta-monthly-tab") === "shared" ? "shared" : "house";
  });
  const pickMonthlyTab = (t: MonthlyTab) => {
    setMonthlyTab(t);
    try {
      window.localStorage.setItem("qatta-monthly-tab", t);
    } catch { /* Storage may be disabled. Keep the in-memory tab. */ }
  };
  const shared = isHome && monthlyTab === "shared";
  const listKind: NewKind = projects ? "project" : shared ? "monthly" : "event";
  const visibleEvents = events.filter((event) =>
    listKind === "project" ? event.type === "project" : listKind === "monthly" ? event.type === "monthly" : event.type !== "project" && event.type !== "monthly",
  );
  const showList = !isHome || shared;
  const [chosen, setChosen] = useState<Partial<Record<NewKind, ListTab>>>(() => ({ ...lastTab }));
  const [openFinished, setOpenFinished] = useState(false);
  const today = isoLocal(new Date());
  const [actionsFor, setActionsFor] = useState<EventSummary | null>(null);
  const live = visibleEvents.filter((e) => !isFinished(e, today));
  const tab = openingTab(chosen[listKind], live, today);
  const pickTab = (t: ListTab) => {
    lastTab[listKind] = t;
    setChosen((x) => ({ ...x, [listKind]: t }));
    setOpenFinished(false);
  };
  const listed = live.filter((e) => listTabOf(e, today) === tab);
  const finished = visibleEvents.filter((e) => isFinished(e, today) && listTabOf(e, today) === tab);
  // النوع اللي ننشئه الحين، و«اختيار» لما يكون الزر في الشهري (مصروف البيت)
  const [creating, setCreating] = useState<NewKind | "pick" | null>(null);
  const [account, setAccount] = useState<AccountView | null>(null);
  // اختصارات أيقونة التطبيق: ?new=event|project|monthly يفتح نموذج الإنشاء مباشرة
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const k = q.get("new");
    if (k !== "event" && k !== "project" && k !== "monthly") return;
    q.delete("new");
    const rest = q.toString();
    history.replaceState(history.state, "", window.location.pathname + (rest ? "?" + rest : "") + window.location.hash);
    setCreating(k);
  }, []);
  // البطاقة العلوية تعرض عنصرًا واحدًا من التبويب المفتوح. وإن لم يبقَ فيه إلا المنتهي عرضته
  const pool = listed.length ? listed : finished;
  const [picked, setPicked] = useState<Partial<Record<NewKind, string>>>(() => ({ ...lastFocus }));
  const pickedAt = pool.findIndex((e) => e.id === picked[listKind]);
  const at = pickedAt >= 0 ? pickedAt : focusIndex(pool, today);
  const pick = (id: string) => {
    lastFocus[listKind] = id;
    setPicked((x) => ({ ...x, [listKind]: id }));
  };
  const step = (by: number) => pick(pool[(at + by + pool.length) % pool.length].id);
  // الحذف من القائمة مباشرة، لصاحب الحدث فقط وبعد التأكيد
  const askDelete = async (e: EventSummary) => {
    if (await ask(`حذف «${e.name}» نهائياً؟ تُحذف كل بنوده ومشاركيه وتسوياته، ولا يمكن إرجاعه.`)) onDeleteEvent?.(e.id);
  };
  const openOne = (id: string) => {
    pick(id);
    onOpen(id);
  };
  const prefs = useAlertPrefs();
  const flags = alertsByEvent(dashboardAlerts(live).filter((a) => prefs[a.kind]));
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // بطاقة الماء في رأس الأحداث. قسم المشاريع له منارته، والشهري له قمره
  const [seaAt, setSeaAt] = useState<HTMLElement | null>(null);
  const isEvents = !isHome && !projects;
  // المنتهي يترتب وحده (lib/finished) ويبقى مطويًا آخر القائمة
  const finishedLabel = projects ? "المكتملة" : shared ? "المتوقفة" : "المنتهية";
  const showFinished = finished.length > 0 && (openFinished || !listed.length);
  const count = (t: ListTab) => live.filter((e) => listTabOf(e, today) === t).length;
  const listTabs = (["first", "second"] as const).map((key) => ({ key, label: count(key) ? `${tr(TAB_LABEL[listKind][key])} (${count(key)})` : TAB_LABEL[listKind][key] }));
  const toolsOf = (e: EventSummary) => ({
    onDelete: e.isOwner && onDeleteEvent ? () => void askDelete(e) : undefined,
    onMore: e.isOwner && ((onDuplicate && e.type !== "monthly" && e.type !== "project") || (onRestore && e.archivedAt && !finishedByItself(e, today))) ? () => setActionsFor(e) : undefined,
  });
  // الحدث في القائمة ينتقل إلى البطاقة، ومنها يُفتح أو يُقلب. والمشروع يُفتح مباشرة
  const toFront = (e: EventSummary) => {
    if (projects || !pool.includes(e)) return openOne(e.id);
    pick(e.id);
    window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
  };
  const rowOf = (e: EventSummary, i: number) => <EventRow key={e.id} e={e} i={i} today={today} flags={flags.get(e.id)} onOpen={() => toFront(e)} {...toolsOf(e)} />;
  // ما في البطاقة لا يتكرر تحتها
  const others = (list: EventSummary[]) => (projects ? list : list.filter((e) => e.id !== pool[at]?.id));
  const overNow = showList && !!pool[at] && (pool[at].running ? runningFigure(pool[at].running!) : focusFigure(pool[at])).kind === "over";
  // فواتير المشروع الظاهر في البطاقة، في سطرها تحت القائمة
  const billsOf = projects && !loading && openProjectBills && pool[at] && !pool[at].projectStats?.restricted ? pool[at] : null;
  // زر + يضيف مصروفًا للعنصر الظاهر، أو ينشئ جديدًا إن لم يوجد
  const addTo = showList && !loading && !failed && pool[at] && !pool[at].projectStats?.restricted ? pool[at] : null;
  const [quick, setQuick] = useState(false);
  const addInto = (q: DistributiveOmit<QuickStart, "eventId">) => {
    if (!addTo) return;
    setQuick(false);
    startQuickAdd({ ...q, eventId: addTo.id });
    openOne(addTo.id);
  };
  const title = isHome ? "الشهري" : projects ? "المشاريع" : "الأحداث";

  return (
    <div className="screen-back mx-auto min-h-dvh max-w-6xl">
      <header data-over={overNow || undefined} data-scene={isHome ? "home" : projects ? "projects" : "events"} className="hero-live hero-main relative overflow-hidden rounded-b-[32px] pb-3 text-white">
        <span aria-hidden className="aurora"><i /><i /><i /></span>
        <h1 className="sr-only">{title}</h1>
        {/* الشعار ثابت في وسط السطر وينكتب بالنور كلما فُتح القسم، والفواتير أوله والتنبيهات آخره */}
        <div className="safe-top relative">
          <span aria-hidden className="ink-glow" />
          <div className="grid h-16 grid-cols-[1fr_auto_1fr] items-center px-4 pt-1.5">
            <div className="flex items-center justify-self-start">
              <button type="button" aria-label="فواتيري" title="فواتيري" onClick={() => { openBills(); window.scrollTo(0, 0); }} className="press relative grid size-10 place-items-center rounded-full bg-white/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] after:absolute after:-inset-1 after:content-[''] hover:bg-white/20">
                <Icon name="receipt" size={18} />
              </button>
            </div>
            <span className="brand-spot"><LightLogo key={section} /></span>
            <div className="flex items-center justify-self-end">
              {mode === "cloud" && <NotificationsBell userId={profile.id} onOpenEvent={onOpen} />}
            </div>
          </div>
        </div>
        {isEvents && !failed && (loading || visibleEvents.length > 0) && (
          <div className="px-4 pt-1.5">
            {!loading && pool.length > 0
              ? <div ref={setSeaAt} className="sea-slot" />
              : <SeaCard pct={50} badge={loading ? undefined : TAB_EMPTY.event[tab].title} label="المتبقي من الميزانية" value={loading ? "…" : "—"} />}
          </div>
        )}
        {showList && !loading && !failed && !visibleEvents.length && (
          <p className="lede relative max-w-[34ch] px-5 pt-6 text-teal-100">
            {isHome
              ? "مصروف بيتك ومصاريفك المشتركة مع أهلك وربعك، شهراً بشهر."
              : projects
                ? "كل مشروع بمراحله وبنوده، والمصروف منه أول بأول."
                : "سفرة أو حفلة أو مناسبة: خطّط، وسجّل المدفوع، وقسّم بالعدل."}
          </p>
        )}
      </header>

      <main className="pb-nav space-y-3 px-4 pt-3">
        {!isHome && !loading && !failed && visibleEvents.length > 0 && (
          <GlassTabs label={projects ? "قائمة المشاريع" : "قائمة الأحداث"} tabs={listTabs} value={tab} onChange={pickTab} />
        )}
        {isHome && (
          <GlassTabs
            label="أقسام الشهري"
            tabs={[
              { key: "house", label: "مصروف البيت" },
              { key: "shared", label: "المصاريف المشتركة" },
            ]}
            value={monthlyTab}
            onChange={pickMonthlyTab}
          />
        )}
        {isHome && !shared && <div ref={setSlot} className="stage" />}
        {!isEvents && showList && loading && <FocusCard title="…" label="المتبقي من الميزانية" value="…" pct={0} tiles={FOCUS_TILES.map((label) => ({ label, value: "…" }))} />}
        {showList && !loading && pool.length > 0 && (
          <EventFocus pool={pool} load={loadBundle} e={pool[at]} today={today} place={{ at, of: pool.length }} sea={isEvents ? seaAt : undefined} flags={flags.get(pool[at].id)} onOpen={() => openOne(pool[at].id)} onStep={pool.length > 1 ? step : undefined} onAdd={addTo ? () => setQuick(true) : undefined} {...toolsOf(pool[at])} />
        )}
        {!isEvents && showList && !loading && !failed && !pool.length && visibleEvents.length > 0 && (
          <FocusCard title={TAB_EMPTY[listKind][tab].title} label={projects && tab === "second" ? "صافي هذا الشهر" : "المتبقي من الميزانية"} value="—" pct={0} tiles={(projects && tab === "second" ? RUN_TILES : FOCUS_TILES).map((label) => ({ label, value: "—" }))} />
        )}
        {billsOf && (
          <button type="button" onClick={() => { pick(billsOf.id); openProjectBills!(billsOf.id); window.scrollTo(0, 0); }} className="press flex min-h-14 w-full items-center gap-3 rounded-2xl bg-surface px-3 py-2 text-start shadow-sm ring-1 ring-sand-200">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-saffron-100 text-saffron-800"><Icon name="receipt" size={20} /></span>
            <span className="min-w-0 flex-1">
              <b className="block text-sm text-ink-900">فواتير المشروع</b>
              <span className="block truncate text-xs text-ink-500" translate="no">{billsOf.name}</span>
            </span>
            {!!billsOf.billIds?.length && <span className="num rounded-full bg-sand-100 px-2.5 py-1 text-sm font-bold text-ink-900">{billsOf.billIds.length}</span>}
            <span className="shrink-0 text-ink-500"><Chevron to="end" /></span>
          </button>
        )}
        {isHome && !shared && <HeaderSlot.Provider value={slot}>{home}</HeaderSlot.Provider>}
        {projects && projectsTop}
        {showList && loading && <MascotLoader compact />}
        {shared && !loading && !failed && visibleEvents.length > 0 && (
          <SubTabs label="قائمة المصاريف المشتركة" tabs={listTabs} value={tab} onChange={pickTab} />
        )}
        {showList && !loading && <WarrantyCard owner={profile.id} openBills={openBills} projects={mode === "cloud" && projects ? live : NO_PROJECTS} onOpen={onOpen} />}
        {showList && failed && (
          <EmptyState art={<Mascot mood="hello" size={150} className="mx-auto" />} title="تعذّر تحميل القائمة">
            <p>بياناتك محفوظة. تحقق من الاتصال ثم أعد المحاولة.</p>
            <Button className="mx-auto mt-4 flex" onClick={onRetry}>إعادة المحاولة</Button>
          </EmptyState>
        )}
        {showList && !loading && !failed && visibleEvents.length === 0 && (
          <EmptyState art={<Mascot mood="hello" size={150} className="mx-auto" />} title={EMPTY[listKind].title}>
            <p>{EMPTY[listKind].body}</p>
            {mode === "cloud" && !profile.phoneNormalized.startsWith("+966") && (
              <p className="mt-2 text-xs">أضافك أحد برقمك؟ يظهر هنا ما شاركه معك بعد أن يوافق عليك من صفحة المشاركين.</p>
            )}
            <Button className="mx-auto mt-4 flex" onClick={() => setCreating(listKind)}>
              <Icon name="plus" size={16} /> {NEW_LABEL[listKind]}
            </Button>
          </EmptyState>
        )}
        {showList && !loading && !failed && listed.length === 0 && visibleEvents.length > 0 && (
          <div className="px-4 py-5 text-center text-sm text-ink-500">
            <p>{TAB_EMPTY[listKind][tab].body}</p>
            {projects && <Button className="mx-auto mt-3 flex" onClick={() => setCreating("project")}><Icon name="plus" size={16} /> {NEW_LABEL.project}</Button>}
          </div>
        )}
        {showList && (others(listed).length > 0 || (updating && visibleEvents.length > 0)) && (
          <section aria-label={TAB_LABEL[listKind][tab]}>
            {(projects || updating) && (<h2 className="mb-2 flex items-baseline gap-1.5 px-1 font-display text-lg font-bold text-teal-900">
              {projects && TAB_LABEL[listKind][tab]}
              {updating && (
                <span role="status" className="ms-auto font-sans text-xs font-semibold text-ink-500">
                  {updating === "now" ? "جارٍ تحديث الأرقام…" : <button type="button" className="underline underline-offset-4" onClick={onRetry}>آخر نسخة محفوظة. تحديث</button>}
                </span>
              )}
            </h2>)}
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{others(listed).map(rowOf)}</ul>
          </section>
        )}
        {showList && !loading && (listed.length > 0 ? finished : others(finished)).length > 0 && (
          <section aria-label={finishedLabel}>
            <button type="button" aria-expanded={showFinished} disabled={!listed.length} onClick={() => setOpenFinished((v) => !v)} className="flex min-h-11 w-full items-center justify-between px-1 text-sm font-semibold text-ink-700">
              <span>{finishedLabel} <span className="num text-ink-500">{finished.length}</span></span>
              {listed.length > 0 && <span aria-hidden className={cx("transition-transform", showFinished ? "rotate-90" : "-rotate-90")}><Chevron to="end" /></span>}
            </button>
            {showFinished && <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{others(finished).map(rowOf)}</ul>}
          </section>
        )}
        {mode === "local" && (
          <p className="pt-2 text-center text-xs text-ink-500">الوضع المحلي: البيانات محفوظة على هذا الجهاز فقط.</p>
        )}
      </main>

      <NavBar
        items={[
          { key: "events", label: "الأحداث", icon: "party", active: section === "events", onClick: () => onSectionChange("events") },
          { key: "projects", label: "المشاريع", icon: "steps", active: projects, onClick: () => onSectionChange("projects") },
          { key: "home", label: "الشهري", icon: "home", active: isHome, onClick: () => onSectionChange("home") },
          { key: "account", label: "حسابي", icon: "user", active: !!account, onClick: () => setAccount("menu") },
        ]}
        add={{
          open: quick || !!creating,
          label: showList ? (addTo ? "إضافة" : NEW_LABEL[listKind]) : "إضافة لمصروف البيت",
          // داخل مصروف البيت: الزر يضيف سطرًا للشهر نفسه، لا حدثًا أو مشروعًا جديدًا
          onClick: () => (showList ? (addTo ? setQuick(true) : setCreating(listKind)) : mode === "cloud" && !demoMode() ? window.dispatchEvent(new Event(PLAN_ADD_EVENT)) : setCreating("pick")),
        }}
      />

      {/* المصروف يُضاف في العنصر الظاهر في البطاقة. نفتحه ونكمل فيه بنفس نماذجه وحفظه */}
      <AddChooser
        open={quick && !!addTo}
        onClose={() => setQuick(false)}
        title={<>إضافة مصروف إلى <span className="text-teal-700" translate="no">{addTo?.name}</span></>}
        currency={addTo?.baseCurrency ?? homeCurrency()}
        newLabel={NEW_LABEL[listKind]}
        onNew={() => { setQuick(false); setCreating(listKind); }}
        onManual={(amount, title) => addInto({ kind: "manual", amount, title })}
        onPaste={(text) => addInto({ kind: "paste", text })}
        onFiles={(files) => addInto({ kind: "bills", files })}
        onBills={() => addInto({ kind: "bills" })}
      />

      <Sheet open={!!actionsFor} onClose={() => setActionsFor(null)} title={actionsFor?.name ?? ""}>
        {actionsFor && (
          <div className="space-y-3">
            {onDuplicate&&actionsFor.isOwner&&actionsFor.type!=="monthly"&&actionsFor.type!=="project"&&<Button className="w-full" variant="secondary" onClick={async ()=>{
              const name=(await askText("اسم الحدث الجديد. تُنسخ الميزانية والبنود المخططة بأسعارها السابقة دون المشاركين أو المواعيد أو المدفوعات.","نسخة من "+actionsFor.name))?.trim();
              if(name){setActionsFor(null);void onDuplicate(actionsFor.id,name)}
            }}>نسخ خطة الحدث</Button>}
            {onRestore && actionsFor.archivedAt && !finishedByItself(actionsFor, today) && (
              <Button
                size="lg"
                variant="secondary"
                className="w-full"
                onClick={() => {
                  onRestore(actionsFor.id);
                  setActionsFor(null);
                }}
              >
                <Icon name="undo" size={18} /> إرجاع إلى الحالية
              </Button>
            )}
            {!isFinished(actionsFor, today) && actionsFor.type !== "monthly" && (
              <p className="text-xs text-ink-500">
                {actionsFor.type === "project" ? "ينتقل إلى «المكتملة» وحده إذا انتهت مراحله ومهامه ودفعاته." : "ينتقل إلى «المنتهية» وحده إذا فات موعده وتسوّت مبالغه."}
              </p>
            )}
          </div>
        )}
      </Sheet>

      <Sheet open={!!account} onClose={() => setAccount(null)} title={ACCOUNT_TITLES[account ?? "menu"]}>
        {account === "menu" && (
          <AccountMenu
            onExport={onExport}
            onDeleteAccount={onDeleteAccount}
            profile={profile}
            isAdmin={isAdmin}
            canFeedback={mode === "cloud"}
            canSms={!!otp && smsLoginEnabled()}
            recovery={recovery}
            onPick={setAccount}
            onSignOut={() => {
              setAccount(null);
              onSignOut();
            }}
          />
        )}
        {account === "theme" && <ThemePicker />}
        {account === "alerts" && <AlertSettings cloud={mode === "cloud"} />}
        {account === "bio" && <BiometricSettings />}
        {account === "insights" && <InsightsPanel profile={profile} cloud={mode === "cloud"} events={events} loadBundle={loadBundle ?? ((id) => getStorage().getBundle(id))} />}
        {account === "feedback" && <FeedbackForm />}
        {account === "password" && (
          <ChangePasswordForm
            onSubmit={onChangePassword}
            otp={otp}
            onDone={() => {
              setAccount(null);
              onPasswordChanged?.();
            }}
          />
        )}
        {account === "email" && recovery && <RecoveryEmail recovery={recovery} owner={profile.id} />}
        {account === "sms" && otp && <SmsLink otp={otp} phone={profile.phoneNormalized} />}
        {account === "delete" && otp && onDeleteAccount && <DeleteAccount otp={otp} phone={profile.phoneNormalized} onDelete={onDeleteAccount} />}
        {account === "name" && <RenameForm current={profile.displayName} onSubmit={onRename} onDone={() => setAccount("menu")} />}
        {account && account !== "menu" && (
          <button onClick={() => setAccount("menu")} className="mt-4 w-full text-center text-xs font-semibold text-teal-700 hover:underline">
            رجوع لحسابي
          </button>
        )}
      </Sheet>

      <Sheet open={creating === "pick"} onClose={() => setCreating(null)} title="إضافة جديد">
        <div className="space-y-2">
          {(["event", "project", "monthly"] as const).map((k) => (
            <button key={k} onClick={() => setCreating(k)} className="press flex w-full items-center gap-3 rounded-2xl bg-sand-100 px-4 py-3 text-start font-semibold text-ink-900 hover:bg-sand-200">
              <Icon name={k === "event" ? "party" : k === "project" ? "steps" : "jar"} size={20} />
              {NEW_LABEL[k]}
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet open={!!creating && creating !== "pick"} onClose={() => setCreating(null)} title={creating && creating !== "pick" ? NEW_LABEL[creating] : ""}>
        {creating && creating !== "pick" && (
          <NewEventForm
            key={creating}
            kind={creating}
            startRunning={projects && tab === "second"}
            onSubmit={(input) => {
              if (input.type === "project") lastTab.project = input.running ? "second" : "first";
              onCreate(input);
              setCreating(null);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

/** آخر عنصر عُرض في كل قسم، حتى ترجع البطاقة له بعد الدخول والخروج */
const lastFocus: Partial<Record<NewKind, string>> = {};
/** التبويب الذي اختاره في كل قسم، حتى يرجع له بعد الدخول والخروج */
const lastTab: Partial<Record<NewKind, ListTab>> = {};
const TAB_LABEL: Record<NewKind, Record<ListTab, string>> = {
  project: { first: "البناء والتنفيذ", second: "قائمة ولها دخل" },
  event: { first: "الحالية", second: "باقي حسابها" },
  monthly: { first: "أديرها", second: "أشارك فيها" },
};
const TAB_EMPTY: Record<NewKind, Record<ListTab, { title: string; body: string }>> = {
  project: {
    first: { title: "لا مشاريع تحت التنفيذ", body: "المشروع الذي ما زال يُبنى أو يُجهَّز يظهر هنا بمراحله وميزانيته." },
    second: { title: "لا مشاريع قائمة", body: "المشروع الذي يشتغل يظهر هنا بدخله ومصاريفه وصافيه كل شهر. ومشروعك الحالي ينتقل إلى هنا وحده إذا بدأت تسجيل دخله." },
  },
  event: {
    first: { title: "لا أحداث حالية", body: "الأحداث القادمة والجارية تظهر هنا." },
    second: { title: "لا شيء باقٍ", body: "الحدث الذي فات موعده وبقيت عليه دفعات أو تحويلات يظهر هنا حتى يتسوّى." },
  },
  monthly: {
    first: { title: "لا مصاريف تديرها", body: "المصاريف المشتركة التي أنشأتها أنت تظهر هنا." },
    second: { title: "لا مصاريف تشارك فيها", body: "المصاريف التي أضافك لها غيرك تظهر هنا." },
  },
};
const RUN_TILES = ["دخل الشهر", "مصاريف الشهر", "الصافي الكلي"];
const FOCUS_TILES = ["الميزانية", "المصروف", "المشاركون"];

/** البطاقة العلوية لحدث أو مشروع أو مصروف مشترك واحد */
function EventFocus({ e, pool, load, today, place, sea, flags = [], onOpen, onStep, onAdd, onMore, onDelete }: { sea?: HTMLElement | null; flags?: Alert[]; onAdd?: () => void; onMore?: () => void; onDelete?: () => void; pool: EventSummary[]; load?: (id: string) => Promise<EventBundle | null>; e: EventSummary; today: string; place: { at: number; of: number }; onOpen: () => void; onStep?: (by: number) => void }) {
  const when = e.archivedAt ? "منتهٍ" : e.type === "monthly" ? "آخر شهر" : whenLabel(e, today);
  const st = e.projectStats;
  const run = e.running;
  const f = run ? runningFigure(run) : focusFigure(e);
  const amount = (v: number) => formatAmount(v, e.baseCurrency);
  // الودجت في أندرويد يعرض آخر حدث شفته هنا
  const label = st?.restricted ? "إنجاز مهامي" : run ? (run.net < 0 ? "خسارة هذا الشهر" : "صافي هذا الشهر") : f.kind === "over" ? "فوق الميزانية" : f.kind === "left" ? "المتبقي من الميزانية" : "المصروف حتى الآن";
  const shown = st?.restricted ? `${st.progress}٪` : formatMoney(f.amount, e.baseCurrency);
  const pct = st?.restricted ? st.progress : f.pct;
  const caption = run && !st?.restricted ? tr("دخل {a} · مصاريف {b}", { a: amount(run.income), b: amount(run.expenses) }) : st?.restricted || !e.plannedTotal ? tr(EVENT_TYPE_LABELS[e.type]) : tr("صرفتوا {a} من {b}", { a: amount(e.actualTotal), b: amount(e.plannedTotal) });
  useEffect(() => {
    pushWidget({ eventId: e.id, title: e.name, label: tr(label), amount: shown, caption, pct, over: f.kind === "over", rtl: getLang() !== "en", quick: tr("قطة سريعة"), scan: tr("امسح رمز"), empty: tr("افتح حسبة لعرض ميزانيتك") });
  }, [e.id, e.name, label, shown, caption, pct, f.kind]);
  const common = {
    title: <span translate="no">{e.name}</span>,
    sub: <><span>{EVENT_TYPE_LABELS[e.type]}</span>{when && <><span aria-hidden>·</span><span>{when}</span></>}</>,
    onOpen,
    openLabel: "فتح",
    onPrev: onStep && (() => onStep(-1)),
    onNext: onStep && (() => onStep(1)),
    prevLabel: "السابق",
    nextLabel: "التالي",
    place,
  };
  // من لا يرى المبالغ يرى إنجاز مهامه فقط
  if (st?.restricted)
    return <FocusCard {...common} beacon={st.progress} label="إنجاز مهامي" value={`${st.progress}٪`} pct={st.progress} tiles={[{ label: "مهامي", value: st.mine.length }, { label: "متأخرة", value: st.late }, { label: "بانتظار الاعتماد", value: st.review }]} />;
  const tiles = run ? [
        { label: "دخل الشهر", value: amount(run.income) },
        { label: "مصاريف الشهر", value: amount(run.expenses) },
        { label: "الصافي الكلي", value: <bdi dir="ltr">{amount(run.totalNet)}</bdi> },
      ] : [
        { label: FOCUS_TILES[0], value: e.plannedTotal > 0 ? amount(e.plannedTotal) : "—" },
        { label: FOCUS_TILES[1], value: amount(e.actualTotal) },
        st ? { label: "الإنجاز", value: `${st.progress}٪` } : { label: FOCUS_TILES[2], value: e.participantCount },
      ];
  if (e.type !== "project")
    return (
      <EventDeck
        pool={pool} at={place.at} load={load} sea={sea} tone={SPINE[e.type]}
        onOpen={onOpen} onStep={onStep} onAdd={onAdd} onMore={onMore} onDelete={onDelete}
        face={{
          title: common.title, badge: common.sub, label, value: shown, over: f.kind === "over", pct: e.plannedTotal > 0 ? f.pct : 50,
          lines: [...(e.plannedTotal > 0 && f.kind !== "spent" ? [{ label: "المصروف", value: amount(e.actualTotal) }] : []), { label: "الميزانية", value: e.plannedTotal > 0 ? amount(e.plannedTotal) : "—" }],
          flags: flags.length || e.unsettled || !e.isOwner ? <EventFlags e={e} flags={flags} /> : undefined,
        }}
      />
    );
  return <ProjectFocus e={e} load={load} card={{ ...common, label, value: shown, over: f.kind === "over", pct: f.pct, tiles, beacon: st?.progress ?? 100 }} />;
}

/** بطاقة المشروع: مراحله وحالة كل واحدة بجانب منارته. المشروع القائم بلا مراحل بناء تظهر أرقامه مكانها */
function ProjectFocus({ e, load, card }: { e: EventSummary; load?: (id: string) => Promise<EventBundle | null>; card: Parameters<typeof FocusCard>[0] }) {
  const { bundle } = useDetails(e, load);
  const stages: Stage[] = e.running ? [] : (bundle?.event.phases ?? []).map((p) => {
    const done = Math.round(phaseProgress(p, bundle?.tasks ?? []) * 100);
    return p.status === "done" || done >= 100 ? { id: p.id, title: p.title, state: "done", note: "مكتمل" }
      : p.status === "paused" ? { id: p.id, title: p.title, state: "next", note: "متوقفة" }
      : p.status === "active" || done > 0 ? { id: p.id, title: p.title, state: "active", note: done > 0 ? `${done}٪` : "جارية" }
      : { id: p.id, title: p.title, state: "next", note: "قادمة" };
  });
  // مشروع قائم بلا مراحل بناء اكتمل بناؤه، فمنارته مضاءة كلها ولا نسبة تُكتب
  const built = !!e.running && !!bundle && !bundle.event.phases?.length && !bundle.tasks?.length;
  return <FocusCard {...card} stages={stages} {...(built ? { beacon: 100, lit: false } : {})} />;
}

const FLAG = "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold";
/** ما يحتاج انتباهك: دفعة قريبة أو متأخرة، وتجاوز، وتحويلات باقية */
function EventFlags({ e, flags }: { e: EventSummary; flags: Alert[] }) {
  return (
    <>
      {!e.isOwner && <Badge tone="saffron">مُضاف إليه</Badge>}
      {flags.map((a) => (
        <span key={a.kind} className={cx(FLAG, a.kind === "due" ? "bg-saffron-100 text-saffron-800" : "bg-over-50 text-over-600")}>
          <span>{a.text}</span> <bdi className="num">{formatMoney(a.amount, a.currency)}</bdi>
        </span>
      ))}
      {!!e.unsettled && !e.archivedAt && <span className={cx(FLAG, "bg-saffron-100 text-saffron-800")}><span>فات موعده وباقي تحويلات</span> <span className="num">{e.unsettled}</span></span>}
    </>
  );
}

/** سطر القائمة: الاسم والموعد والباقي بنظرة، وما يحتاج انتباهك مكتوب تحته */
function EventRow({ e, i, today, flags = [], onOpen, onMore, onDelete }: { e: EventSummary; i: number; today: string; flags?: Alert[]; onOpen: () => void; onMore?: () => void; onDelete?: () => void }) {
  const st = e.projectStats;
  const run = e.running;
  const f = run ? runningFigure(run) : focusFigure(e);
  const over = f.kind === "over" && !st?.restricted;
  const when = e.type === "monthly" ? null : whenLabel(e, today);
  const label = st?.restricted ? "إنجاز مهامي" : run ? (over ? "خسارة هذا الشهر" : "صافي هذا الشهر") : over ? "تجاوز" : f.kind === "left" ? "متبقي" : "المصروف";
  return (
    <li>
      <Card className={cx("spine rise relative h-full cursor-pointer py-3 pe-1.5 ps-4", isFinished(e, today) && "is-done")} style={{ "--spine": over ? "var(--color-over-600)" : SPINE[e.type], "--d": `${Math.min(i, 8) * 40}ms` } as CSSProperties}>
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1">
            {/* الزر يغطي السطر كله، وزر الخيارات فوقه */}
            <button type="button" onClick={onOpen} className="block w-full truncate text-start font-display text-base font-bold leading-snug text-ink-900 after:absolute after:inset-0 after:content-['']"><span translate="no">{e.name}</span></button>
            <p className="flex gap-1 truncate text-xs text-ink-500">
              <span>{EVENT_TYPE_LABELS[e.type]}</span>
              {when && <><span aria-hidden>·</span><span>{when}</span></>}
              {st && !st.restricted && !run && <><span aria-hidden>·</span><span>الإنجاز <span className="num">{st.progress}٪</span></span></>}
              {!st && <><span aria-hidden>·</span><span role="img" aria-label={`عدد المشاركين ${e.participantCount}`} className="num inline-flex items-center gap-1"><Icon name="users" size={13} />{e.participantCount}</span></>}
            </p>
          </div>
          <div className={cx("shrink-0 text-end", !onMore && !onDelete && "pe-2.5")}>
            <span className="block"><b className={cx("num text-sm font-bold", over ? "text-over-600" : "text-ink-900")}>{st?.restricted ? `${st.progress}٪` : formatMoney(f.amount, e.baseCurrency)}</b></span>
            <span className="block text-xs text-ink-500">{label}</span>
          </div>
          {(onMore || onDelete) && (
            <div className="relative z-10 flex shrink-0">
              {onMore && (
                <button type="button" aria-label={`خيارات ${e.name}`} onClick={onMore} className="press -me-1.5 grid h-11 w-9 place-items-center rounded-full text-ink-500 hover:bg-sand-100">
                  <Icon name="more" size={20} />
                </button>
              )}
              {onDelete && <DeleteIcon name={e.name} onClick={onDelete} className="!w-9" />}
            </div>
          )}
        </div>
        {(flags.length > 0 || !e.isOwner || (e.unsettled && !e.archivedAt) || !!st?.late || !!st?.review) && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <EventFlags e={e} flags={flags} />
            {!!st?.late && <span className={cx(FLAG, "bg-over-50 text-over-600")}><span>مهام متأخرة</span> <span className="num">{st.late}</span></span>}
            {!!st?.review && <span className={cx(FLAG, "bg-saffron-100 text-saffron-800")}><span>بانتظار الاعتماد</span> <span className="num">{st.review}</span></span>}
          </div>
        )}
      </Card>
    </li>
  );
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type MonthlyTab = "house" | "shared";
type NewKind = "event" | "project" | "monthly";
const NEW_LABEL: Record<NewKind, string> = { event: "حدث جديد", project: "مشروع جديد", monthly: "مصروف مشترك جديد" };
const EMPTY: Record<NewKind, { title: string; body: string }> = {
  event: { title: "لا توجد أحداث بعد", body: "ابدأ بإنشاء سفرة أو حفلة، وأضف أصحابك برقم الجوال." },
  project: { title: "لا توجد مشاريع بعد", body: "أنشئ مشروعًا وسجّل بنوده ومصاريفه." },
  monthly: { title: "ما عندك مصروف مشترك بعد", body: "للاستراحة أو الشقة أو أي مصروف يتقاسمه أكثر من شخص كل شهر: لكل شهر بنوده وتسويته، ومن دخل ومن طلع." },
};

/** حدث جديد: الاسم والنوع فقط. التواريخ والعملة والميزانية لاحقاً من «تعديل الخطة» والإعدادات */
function NewEventForm({ onSubmit, kind, startRunning = false }: { kind: NewKind; startRunning?: boolean; onSubmit: (input: NewEventInput) => void }) {
  const project = kind === "project";
  const [name, setName] = useState("");
  const [running, setRunning] = useState(startRunning);
  const [type, setType] = useState<EventType>(kind === "project" ? "project" : kind === "monthly" ? "monthly" : "trip");
  const [mode, setMode] = useState<"total" | "items">("total");
  const [total, setTotal] = useState("");
  const [rows, setRows] = useState<{ id: number; title: string; amount: string }[]>([{ id: 1, title: "", amount: "" }]);
  const [people, setPeople] = useState<{ id: number; name: string; phone: string }[]>([]);
  const monthly = type === "monthly";
  // التواريخ والعملة من البداية، حتى لا تبدأ رحلة سويسرا بالريال ثم تحتاج تحويلًا لاحقًا
  const [currency, setCurrency] = useState<string>(() => homeCurrency());
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const badDates = !!from && !!to && to < from;
  const phoneOf = (t: string) => (t.trim() ? normalizePhone(t, homeCountry()) : null);
  const badPhone = people.some((p) => p.phone.trim() && !isValidPhone(phoneOf(p.phone)));
  const setPerson = (id: number, patch: Partial<{ name: string; phone: string }>) => setPeople((xs) => xs.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const [canPick, setCanPick] = useState(false);
  useEffect(() => setCanPick(contactsSupported()), []);
  const [pickMsg, setPickMsg] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  // لو رجع للصفحة والقائمة ما ردّت، نقول له بدل ما يبقى ينتظر بدون شي
  useEffect(() => {
    // القائمة داخل الصفحة نفسها (التطبيق والآيفون)، فما يحتاج هذا التنبيه
    if (!picking || picksInPage()) return;
    let t = 0;
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(t);
      t = window.setTimeout(() => setPickMsg(STUCK_PICK), 2500);
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [picking]);
  /** يضيف أسماء (من الجهات أو ملصوقة) بدون تكرار الأرقام، ويشيل الصفوف الفاضية */
  const addPicked = (picked: PickedContact[], replaceId?: number) =>
    setPeople((xs) => {
      const base = replaceId == null ? xs : xs.filter((x) => x.id !== replaceId);
      const have = new Set(base.map((x) => phoneOf(x.phone)).filter(Boolean));
      const kept = base.filter((x) => x.name.trim() || x.phone.trim());
      let id = Math.max(0, ...xs.map((x) => x.id));
      const added = picked
        .filter((c) => !c.phoneNormalized || !have.has(c.phoneNormalized))
        .map((c) => ({ id: ++id, name: c.name, phone: c.phoneNormalized ? formatPhoneDisplay(c.phoneNormalized) : "" }));
      return [...kept, ...added];
    });
  const onPastePeople = (id: number) => (e: ClipboardEvent<HTMLInputElement>) => {
    const parsed = parsePastedPeople(e.clipboardData.getData("text"));
    if (!parsed.length) return;
    e.preventDefault();
    addPicked(parsed, id);
    setPickMsg(null);
  };
  const fromContacts = async () => {
    setPickMsg(null);
    setPicking(true);
    const res = await pickContacts();
    setPicking(false);
    const picked = res.contacts;
    if (!picked.length) {
      setPickMsg(pickProblem(res));
      // خانة جاهزة يلصق فيها الاسم والرقم
      if (res.early) setPeople((xs) => (xs.length ? xs : [{ id: 1, name: "", phone: "" }]));
      return;
    }
    addPicked(picked);
    setPickMsg(null);
  };
  const contactsBtn = canPick && (
    <button
      type="button"
      onClick={fromContacts}
      disabled={picking}
      className="press inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-teal-800 hover:bg-teal-50"
    >
      <Icon name="users" size={14} />
      من الجهات
    </button>
  );
  const amountOf = (t: string) => Math.max(0, parseAmountInput(t) ?? 0);
  const itemsSum = rows.reduce((a, r) => a + amountOf(r.amount), 0);

  const create = () => {
    if (!name.trim() || badPhone || badDates) return;
    const participants = people
      .filter((p) => p.name.trim() || p.phone.trim())
      .map((p) => {
        const ph = phoneOf(p.phone);
        return { name: p.name.trim() || formatPhoneDisplay(ph), phoneNormalized: ph };
      });
    const base = { name, type, ...(participants.length ? { participants } : {}), ...(!project && !monthly ? { baseCurrency: currency, startDate: from || null, endDate: to || from || null } : { baseCurrency: homeCurrency() }) };
    if (monthly) return onSubmit(base);
    if (project && running) return onSubmit({ ...base, running: true });
    const amounts=mode==="total"?[total]:rows.map(row=>row.amount);
    if(amounts.some(raw=>raw.trim()&&parseAmountInput(raw)==null))return void tell("راجع المبالغ. اكتب الآلاف دون فواصل والكسور بنقطة.");
    if (mode === "total") {
      const t = amountOf(total);
      return onSubmit({ ...base, ...(t > 0 ? { budgetMode: "top_down" as const, totalBudget: t } : {}) });
    }
    const items = rows.filter((r) => r.title.trim() || amountOf(r.amount) > 0).map((r) => ({ title: r.title, plannedAmount: amountOf(r.amount) }));
    onSubmit({ ...base, items });
  };
  const setRow = (id: number, patch: Partial<{ title: string; amount: string }>) => setRows((xs) => xs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      {kind === "event" && (
        <div className="grid grid-cols-4 gap-2">
          {(Object.keys(EVENT_TYPE_LABELS) as EventType[])
            .filter((t) => t !== "project" && t !== "monthly")
            .map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={cx(
                  "press rounded-[14px] border p-2 text-center text-xs font-semibold",
                  type === t ? "border-teal-600/60 bg-teal-50/90 text-teal-900 shadow-[0_6px_16px_-8px_rgb(29_128_119/0.6)]" : "border-sand-200/80 bg-surface/50 text-ink-700",
                )}
              >
                <span className="mx-auto mb-1 block w-fit"><Glyph e={EVENT_TYPE_ICONS[t]} size={22} /></span>
                {EVENT_TYPE_LABELS[t]}
              </button>
            ))}
        </div>
      )}
      <Field label={project ? "اسم المشروع" : monthly ? "اسم المصروف المشترك" : "اسم الحدث"} hint={monthly ? "كل شهر له بنوده وتسويته، وتضيف ربعك برقم الجوال" : undefined}>
        <TextInput
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={project ? "مثال: متجر منزلي" : monthly ? "مثال: الاستراحة" : "مثال: سفرة سويسرا الصيفية"}
          enterKeyHint="next"
        />
      </Field>
      {project && (
        <Field group label="حالة المشروع" hint={running ? "يشتغل الآن: دخل ومصاريف وصافي كل شهر، بلا مراحل" : "مراحل ومهام وميزانية. وإذا صار له دخل تكمل عليه من نفس المشروع"}>
          <Segmented value={running ? "running" : "build"} onChange={(v) => setRunning(v === "running")} options={[{ value: "build", label: "تحت التنفيذ" }, { value: "running", label: "قائم وله دخل" }]} />
        </Field>
      )}
      {!monthly && !project && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="من تاريخ">
            <TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="إلى تاريخ" error={badDates ? "تاريخ النهاية قبل البداية" : null} errorId="new-event-to">
            <TextInput type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-invalid={badDates} />
          </Field>
          <Field label="العملة الأساسية" className="col-span-2" hint="عملة الميزانية والتسوية. تقدر تسجل كل مصروف بعملته.">
            <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </Field>
        </div>
      )}
      {!monthly && !running && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-ink-700">الميزانية</span>
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: "total", label: "مبلغ إجمالي" },
                { value: "items", label: "بالبنود" },
              ]}
            />
          </div>
          {mode === "total" ? (
            <TextInput
              inputMode="decimal"
              dir="ltr"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
              placeholder="0"
              aria-label="المبلغ الإجمالي"
              className="text-left tabular-nums"
            />
          ) : (
            <div className="space-y-2">
              {rows.map((r, i) => (
                <div key={r.id} className="flex items-center gap-2">
                  <TextInput
                    value={r.title}
                    onChange={(e) => setRow(r.id, { title: e.target.value })}
                    placeholder={i === 0 ? (project ? "مثال: المعدات" : "مثال: الطيران") : "بند"}
                    aria-label={`اسم البند ${i + 1}`}
                    className="min-w-0 flex-[3]"
                  />
                  <TextInput
                    inputMode="decimal"
                    dir="ltr"
                    value={r.amount}
                    onChange={(e) => setRow(r.id, { amount: e.target.value })}
                    placeholder="0"
                    aria-label={`مبلغ البند ${i + 1}`}
                    className="min-w-0 flex-[2] text-left tabular-nums"
                  />
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setRows((xs) => xs.filter((x) => x.id !== r.id))}
                      className="press grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-500 hover:bg-sand-100"
                      aria-label={`حذف البند ${i + 1}`}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  )}
                </div>
              ))}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setRows((xs) => [...xs, { id: Math.max(0, ...xs.map((x) => x.id)) + 1, title: "", amount: "" }])}
                  className="press inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-teal-800 hover:bg-teal-50"
                >
                  <Icon name="plus" size={14} />
                  بند آخر
                </button>
                {itemsSum > 0 && <span className="text-sm text-ink-500">المجموع <span className="num">{formatMoney(itemsSum, project || monthly ? homeCurrency() : currency)}</span></span>}
              </div>
            </div>
          )}
          <p className="text-xs text-ink-500">تقدر تتركها فاضية وتضبطها بعدين.</p>
        </div>
      )}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-ink-700">
            المشاركون <span className="font-normal text-ink-500">(اختياري)</span>
          </span>
          {people.length === 0 && (
            <div className="flex items-center gap-1">
            {contactsBtn}
            <button
              type="button"
              onClick={() => setPeople([{ id: 1, name: "", phone: "" }])}
              className="press inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-teal-800 hover:bg-teal-50"
            >
              <Icon name="plus" size={14} />
              أضف مشاركين
            </button>
            </div>
          )}
        </div>
        {pickMsg && <p role="alert" className="rounded-xl bg-sand-100 px-3 py-2 text-sm text-over-600">{pickMsg}</p>}
        {people.length > 0 && (
          <>
            {people.map((p, i) => {
              const bad = !!p.phone.trim() && !isValidPhone(phoneOf(p.phone));
              return (
                <div key={p.id} className="flex items-center gap-2">
                  <TextInput
                    value={p.name}
                    onChange={(e) => setPerson(p.id, { name: e.target.value })}
                    onPaste={onPastePeople(p.id)}
                    placeholder={i === 0 ? "مثال: خالد" : "الاسم"}
                    aria-label={`اسم المشارك ${i + 1}`}
                    className="min-w-0 flex-[2]"
                  />
                  <TextInput
                    inputMode="tel"
                    dir="ltr"
                    value={p.phone}
                    onChange={(e) => setPerson(p.id, { phone: toLatinDigits(e.target.value) })}
                    placeholder={homeCountry() === "966" ? "05x (اختياري)" : "الجوال (اختياري)"}
                    aria-label={`جوال المشارك ${i + 1}`}
                    aria-invalid={bad || undefined}
                    className={cx("min-w-0 flex-[3] !px-2 text-left tabular-nums", bad && "!border-over-600/60")}
                  />
                  <button
                    type="button"
                    onClick={() => setPeople((xs) => xs.filter((x) => x.id !== p.id))}
                    className="press grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-500 hover:bg-sand-100"
                    aria-label={`حذف المشارك ${i + 1}`}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              );
            })}
            <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setPeople((xs) => [...xs, { id: Math.max(0, ...xs.map((x) => x.id)) + 1, name: "", phone: "" }])}
              className="press inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-teal-800 hover:bg-teal-50"
            >
              <Icon name="plus" size={14} />
              مشارك آخر
            </button>
            {contactsBtn}
            </div>
            <p className={cx("text-xs", badPhone ? "text-over-600" : "text-ink-500")}>
              {badPhone ? "فيه رقم جوال مو صحيح، صحّحه أو امسحه." : "بالرقم يشوف الحدث في حسابه أول ما يدخل. وأنت مضاف تلقائي."}
            </p>
          </>
        )}
      </div>
      {/* زر الإنشاء يبقى ظاهر تحت النافذة حتى والكيبورد مفتوح */}
      <div className="sticky bottom-0 z-10 -mx-5 -mb-5 bg-surface/95 px-5 pb-5 pt-3">
        <Button type="submit" size="lg" className="h-14 w-full text-lg" disabled={!name.trim() || badPhone}>
          إنشاء
        </Button>
      </div>
    </form>
  );
}

type AccountView = "menu" | "email" | "theme" | "password" | "name" | "feedback" | "sms" | "delete" | "alerts" | "insights" | "bio";

/** ربط رقم الجوال بالحساب حتى يصير الدخول برسالة إلى نفس البيانات */
function SmsLink({ otp, phone }: { otp: OtpAuth; phone: string }) {
  const [linked, setLinked] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    otp.linkedPhone().then((p) => live && setLinked(p)).catch(() => live && setLinked(null));
    return () => {
      live = false;
    };
  }, [otp]);
  if (linked === undefined) return <p className="text-sm text-ink-500">لحظة…</p>;
  if (linked)
    return (
      <p className="rounded-xl bg-save-50 px-3 py-3 text-sm font-semibold text-save-600">
        رقمك <bdi dir="ltr">{formatPhoneDisplay(linked)}</bdi> مربوط. تقدر تدخل برسالة SMS وتصل لنفس بياناتك. الرمز السري يبقى يعمل.
      </p>
    );
  return (
    <div className="space-y-3">
      <p className="text-sm leading-relaxed text-ink-700">نرسل رمزًا إلى رقمك المسجل للتأكد أنه لك. بعدها تقدر تدخل برسالة بدل الرمز السري، وتبقى بياناتك كما هي.</p>
      {/^\+9665\d{8}$/.test(phone) ? (
        <SmsCode otp={otp} purpose="link" initialPhone={phone} onLinked={() => setLinked(phone)} />
      ) : (
        <p className="rounded-xl bg-sand-100 px-3 py-2 text-sm">الدخول برسالة متاح حاليًا للأرقام السعودية فقط.</p>
      )}
    </div>
  );
}
/** حذف الحساب بتأكيد رمز SMS إلى الرقم المربوط. إن لم يكن مربوطًا، ربطه برمز يكفي للتأكيد */
function DeleteAccount({ otp, phone, onDelete }: { otp: OtpAuth; phone: string; onDelete: () => Promise<void> }) {
  const [linked, setLinked] = useState<string | null | undefined>(undefined);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    otp.linkedPhone().then((p) => live && setLinked(p)).catch(() => live && setLinked(null));
    return () => {
      live = false;
    };
  }, [otp]);
  const warn = (
    <p className="rounded-xl bg-over-50 px-3 py-3 text-sm leading-relaxed text-over-600">
      حذف الحساب نهائي ولا يمكن إرجاعه. تُحذف الأحداث والمشاريع والميزانيات التي أنشأتها لكل المشاركين، ورسائلك وفواتيرك المتزامنة. نزّل نسخة من «تصدير بياناتي» قبلها إن احتجت.
    </p>
  );
  if (linked === undefined) return <p className="text-sm text-ink-500">لحظة…</p>;
  if (confirmed)
    return (
      <div className="space-y-3">
        {warn}
        <p className="text-sm font-semibold text-save-600">تأكدنا من رقمك. اضغط الزر لحذف الحساب الآن.</p>
        <Button
          variant="danger"
          size="lg"
          className="w-full"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onDelete();
            } catch (e) {
              void tell(e instanceof Error ? e.message : "تعذّر حذف الحساب");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "لحظة…" : "حذف الحساب نهائيًا"}
        </Button>
      </div>
    );
  if (linked)
    return (
      <div className="space-y-3">
        {warn}
        <p className="text-sm text-ink-700">للتأكد أنك صاحب الحساب نرسل رمزًا إلى رقمك المربوط.</p>
        <SmsCode otp={otp} purpose="confirm" initialPhone={linked} onConfirmed={() => setConfirmed(true)} />
      </div>
    );
  return (
    <div className="space-y-3">
      {warn}
      {/^\+9665\d{8}$/.test(phone) ? (
        <>
          <p className="text-sm text-ink-700">للتأكد أنك صاحب الحساب نرسل رمزًا إلى رقمك، ويُربط الرقم بحسابك.</p>
          <SmsCode otp={otp} purpose="link" initialPhone={phone} onLinked={() => setConfirmed(true)} />
        </>
      ) : (
        <p className="rounded-xl bg-sand-100 px-3 py-2 text-sm">تأكيد الحذف برسالة متاح حاليًا للأرقام السعودية فقط. تواصل معنا من «اقترح علينا» لحذف الحساب.</p>
      )}
    </div>
  );
}
const ACCOUNT_TITLES: Record<AccountView, string> = { menu: "حسابي", theme: "المظهر", password: "تغيير الرمز السري", name: "تعديل الاسم", feedback: "اقترح علينا", sms: "الدخول برسالة SMS", email: "بريد الاستعادة", delete: "حذف الحساب", alerts: "التنبيهات", insights: "التحليل الذكي", bio: "القفل بالبصمة" };

function AccountMenu({ profile, isAdmin, canFeedback, canSms, recovery, onPick, onSignOut, onExport, onDeleteAccount }: { profile: Profile; isAdmin: boolean; canFeedback: boolean; canSms: boolean; recovery?: EmailRecovery; onPick: (v: AccountView) => void; onSignOut: () => void; onExport?: () => Promise<void>; onDeleteAccount?: () => Promise<void> }) {
  const row = "press flex w-full items-center gap-3 px-4 py-3.5 text-start text-sm font-semibold hover:bg-surface/60";
  const [exporting, setExporting] = useState(false);
  return (
    <div className="space-y-4">
      <div className="hero-bg flex items-center gap-3 rounded-[20px] p-4 text-white">
        <div className="fab-core font-display grid h-12 w-12 shrink-0 place-items-center rounded-full text-2xl font-bold">
          {profile.displayName.trim().charAt(0) || "ح"}
        </div>
        <div className="min-w-0">
          <p className="truncate text-lg font-bold">{profile.displayName}</p>
          <p className="num text-xs text-teal-100">{formatPhoneDisplay(profile.phoneNormalized)}</p>
        </div>
      </div>
      <button type="button" onClick={() => onPick("insights")} className="press flex w-full items-center gap-3 rounded-[20px] border border-teal-600/30 bg-teal-50 px-4 py-3.5 text-start">
        <IconChip name="spark" size={18} className="sm" />
        <span className="min-w-0 flex-1">
          <b className="block text-sm text-teal-900">التحليل الذكي لكل حساباتك</b>
          <span className="block text-xs text-ink-700">رحلاتك ومشاريعك وبيتك وفواتيرك في نظرة وحدة</span>
        </span>
        <Icon name="forward" size={16} className="text-teal-800" />
      </button>
      <Card className="divide-y divide-sand-100 overflow-hidden">
        <button className={row} onClick={() => onPick("name")}>
          <IconChip name="pen" size={18} className="sm" />
          <span className="flex-1">تعديل الاسم</span>
        </button>
        <button className={row} onClick={() => onPick("theme")}>
          <IconChip name="palette" size={18} className="sm" />
          <span className="flex-1">المظهر</span>
        </button>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-sm font-semibold">
          <IconChip name="globe" size={18} className="sm" />
          <span className="grow whitespace-nowrap">اللغة</span>
          <LangSwitch className="ms-auto shrink-0" />
        </div>
        <button className={row} onClick={() => onPick("alerts")}>
          <IconChip name="bell" size={18} className="sm" />
          <span className="flex-1">التنبيهات</span>
        </button>
        <button className={row} onClick={() => window.dispatchEvent(new Event(QUICK_SPLIT_EVENT))}>
          <IconChip name="coins" size={18} className="sm" />
          <span className="flex-1">قطة سريعة</span>
        </button>
        <button className={row} onClick={() => window.dispatchEvent(new Event(SCAN_EVENT))}>
          <IconChip name="qr" size={18} className="sm" />
          <span className="flex-1">امسح رمز QR</span>
        </button>
        {isNativeApp() && (
          <button className={row} onClick={() => window.dispatchEvent(new Event(INTRO_EVENT))}>
            <IconChip name="spark" size={18} className="sm" />
            <span className="flex-1">جولة في حسبة</span>
          </button>
        )}
        {isNativeApp() && (
          <button className={row} onClick={() => onPick("bio")}>
            <IconChip name="lock" size={18} className="sm" />
            <span className="flex-1">القفل بالبصمة</span>
          </button>
        )}
        <button className={row} onClick={() => onPick("password")}>
          <IconChip name="key" size={18} className="sm" />
          <span className="flex-1">الرمز السري</span>
        </button>
        {canSms && (
          <button className={row} onClick={() => onPick("sms")}>
            <IconChip name="key" size={18} className="sm" />
            <span className="flex-1">الدخول برسالة SMS</span>
          </button>
        )}
        {recovery && (
          <button className={row} onClick={() => onPick("email")}>
            <IconChip name="key" size={18} className="sm" />
            <span className="flex-1">بريد الاستعادة</span>
          </button>
        )}
        {canFeedback && (
          <button className={row} onClick={() => onPick("feedback")}>
            <IconChip name="bulb" size={18} className="sm" />
            <span className="flex-1">اقترح علينا</span>
          </button>
        )}
        {onExport && (
          <button
            className={row}
            disabled={exporting}
            onClick={async () => {
              setExporting(true);
              try {
                await onExport();
              } catch {
                void tell("تعذّر تجهيز الملف. تحقق من الاتصال وأعد المحاولة.");
              } finally {
                setExporting(false);
              }
            }}
          >
            <IconChip name="file" size={18} className="sm" />
            <span className="flex-1">{exporting ? "جارٍ تجهيز الملف…" : "تصدير بياناتي"}</span>
          </button>
        )}
        {isAdmin && (
          <a className={row} href="/admin">
            <IconChip name="shield" size={18} className="sm" />
            <span className="flex-1">لوحة الأدمن</span>
          </a>
        )}
      </Card>
      <LegacyLocalData />
      <p className="text-center text-xs text-ink-500">
        <a href="/privacy" className="inline-flex min-h-11 items-center px-2 underline">سياسة الخصوصية</a>·
        <a href="/terms" className="inline-flex min-h-11 items-center px-2 underline">شروط الاستخدام</a>
      </p>
      <Button variant="danger" className="w-full" onClick={onSignOut}>
        تسجيل الخروج
      </Button>
      {onDeleteAccount && (
        <button
          type="button"
          className="mx-auto block min-h-11 px-3 text-sm font-semibold text-over-600 underline"
          onClick={async () => {
            if (canSms) return onPick("delete");
            const typed = await askText("حذف الحساب نهائي ولا يمكن إرجاعه. تُحذف الأحداث والمشاريع والميزانيات التي أنشأتها لكل المشاركين، ورسائلك وفواتيرك المتزامنة. نزّل نسخة من «تصدير بياناتي» قبلها إن احتجت.\n\nاكتب كلمة «حذف» للتأكيد:", "", { ok: "حذف الحساب" });
            if (typed == null) return;
            if (typed.trim() !== "حذف") return void tell("لم يُحذف الحساب: اكتب كلمة «حذف» بالضبط.");
            try {
              await onDeleteAccount();
            } catch (e) {
              void tell(e instanceof Error ? e.message : "تعذّر حذف الحساب");
            }
          }}
        >
          حذف الحساب نهائيًا
        </button>
      )}
    </div>
  );
}

/** بيانات الوضع المحلي القديم الباقية في هذا المتصفح (تظهر فقط في وضع السحابة) */
function LegacyLocalData() {
  const [info, setInfo] = useState<LegacySummary | null>(null);
  useEffect(() => {
    if (getStorage().mode !== "cloud" || window.sessionStorage.getItem("qatta-demo") === "1") return;
    setInfo(legacySummary(window.localStorage.getItem(LEGACY_LOCAL_KEY)));
  }, []);
  if (!info) return null;
  const download = () => {
    const raw = window.localStorage.getItem(LEGACY_LOCAL_KEY);
    if (!raw) return;
    const url = URL.createObjectURL(new Blob([legacyExport(raw)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `hasba-device-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const remove = async () => {
    if (!(await ask("حذف البيانات القديمة من هذا المتصفح؟ لا تؤثر على حسابك، ولا يمكن إرجاعها إن لم تنزّل نسخة."))) return;
    window.localStorage.removeItem(LEGACY_LOCAL_KEY);
    setInfo(null);
  };
  return (
    <Card className="space-y-2 p-4 text-sm">
      <p className="font-semibold">بيانات قديمة محفوظة في هذا المتصفح فقط</p>
      <p className="text-ink-500">
        {info.events ? `${info.events} ${info.events === 1 ? "حدث" : "أحداث"}${info.names.length ? ": " + info.names.join("، ") : ""}` : "ملف شخصي بلا أحداث"}. هذه من نسخة سابقة للتطبيق ولا تظهر في حسابك. نزّلها إن احتجتها، ثم احذفها من الجهاز، خاصة إن كان الجهاز مشتركًا.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={download}>تنزيل نسخة</Button>
        <Button variant="danger" onClick={() => void remove()}>حذف من الجهاز</Button>
      </div>
    </Card>
  );
}

function RenameForm({ current, onSubmit, onDone }: { current: string; onSubmit: (name: string) => Promise<void>; onDone: () => void }) {
  const [name, setName] = useState(/^\+?\d+$/.test(current) ? "" : current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return setError("اكتب اسمك");
        setBusy(true);
        setError(null);
        try {
          await onSubmit(name.trim());
          onDone();
        } catch (err) {
          setError(err instanceof Error ? err.message : "تعذّر حفظ الاسم");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="اسمك كما يظهر للمشاركين">
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: أحمد" autoFocus={canAutoFocus()} autoComplete="name" />
      </Field>
      {error && (
        <p role="alert" className="text-sm font-semibold text-over-600">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? "لحظة…" : "حفظ الاسم"}
      </Button>
    </form>
  );
}

function useAlertPrefs(): AlertPrefs {
  const [p, set] = useState<AlertPrefs>(() => readAlertPrefs());
  useEffect(() => {
    const on = () => set(readAlertPrefs());
    window.addEventListener("qatta-alert-prefs", on);
    return () => window.removeEventListener("qatta-alert-prefs", on);
  }, []);
  return p;
}

const demoMode = () => typeof window !== "undefined" && window.sessionStorage.getItem("qatta-demo") === "1";

/** إشعارات على هذا الجهاز (Web Push): رسائل المحادثة والإشارات والإعلانات تصل والتطبيق مغلق */
function DevicePush() {
  const [state, setState] = useState<PushState | "loading">("loading");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  /** ننتظر جواب صاحب الجهاز: هل ظهر الإشعار؟ أندرويد لا يخبرنا بذلك */
  const [ask, setAsk] = useState<"push" | "plain" | null>(null);
  const app = !!nativePush();
  const android = !app && /Android/i.test(navigator.userAgent);
  const db = getSupabase();
  useEffect(() => { void pushState().then(setState).catch(() => setState("unsupported")); }, []);
  if (!db || state === "loading" || state === "unconfigured") return null;
  const toggle = async () => {
    setBusy(true); setErr(""); setNote(""); setAsk(null);
    try { setState(state === "on" ? await disablePush(db) : await enablePush(db, getLang())); }
    catch { setErr("تعذّر تفعيل الإشعارات الآن. حاول مرة ثانية."); }
    finally { setBusy(false); }
  };
  const test = async () => {
    setBusy(true); setErr(""); setAsk(null); setNote("نرسل الإشعار وننتظر وصوله لجوالك…");
    try {
      const r = await testPush(db, langHeaders(), getLang());
      // قبل السؤال: يبقى عندنا ما أكده الجهاز حتى لو لم يجب صاحبه
      if (r === "shown" || r === "blocked" || r === "lost") await reportPush(db, `device:${r}`);
      setNote("");
      if (app && (r === "shown" || r === "lost")) {
        // في التطبيق: الإشعار يوصل من Firebase، ولو التطبيق مفتوح نسمعه مباشرة
        if (r === "shown") setNote("وصل الإشعار، والإشعارات شغالة على هذا الجهاز.");
        else setNote("أرسلنا الإشعار. إن لم يظهر خلال دقيقة، فافتح إعدادات الجوال ← التطبيقات ← حسبة ← الإشعارات وفعّلها.");
        return;
      }
      if (r === "shown" && android) setAsk("push");
      else if (r === "shown") setNote("وصل الإشعار، وهو الآن في قائمة إشعارات جهازك.");
      else if (r === "blocked") setErr("وصل الإشعار، لكن المتصفح منع عرضه. فعّل إشعاراته من إعدادات الجوال ← التطبيقات ← المتصفح ← الإشعارات.");
      else if (r === "lost") setErr("أُرسل الإشعار ولم يصل لهذا الجهاز، فجدّدنا اشتراكه. انتظر عشر ثوانٍ وجرّب مرة ثانية. إن تكرر، فتأكد من الإنترنت ومن أن توفير البطارية لا يوقف المتصفح.");
      else if (r === "wait") setNote("انتظر عشر ثوانٍ ثم جرّب مرة ثانية.");
      else { setState(await disablePush(db)); setErr("انتهى اشتراك هذا الجهاز. اضغط «تفعيل» لتجديده."); }
    } catch { setNote(""); setErr("تعذّر إرسال الإشعار التجريبي الآن. حاول مرة ثانية."); }
    finally { setBusy(false); }
  };
  const answer = async (seen: boolean) => {
    const way = ask!;
    setBusy(true); setAsk(null);
    try {
      const device = await reportPush(db, `${way}:${seen ? "yes" : "no"}`);
      if (seen) setNote(way === "push" ? "ممتاز، الإشعارات شغالة على هذا الجهاز." : "ظهر الإشعار المبسّط. سجّلنا ذلك، ونعدّل إشعارات حسبة لتظهر مثله.");
      else if (way === "push") { await plainNotification("حسبة", "إشعار مبسّط للتجربة."); setAsk("plain"); }
      else if (device.installed) setErr("حسبة مثبتة كتطبيق على هذا الجوال، والمتصفح يسلّمه الإشعارات بدل أن يعرضها. افتح إعدادات الجوال ← التطبيقات ← حسبة ← الإشعارات، وفعّلها، ثم جرّب مرة ثانية.");
      else setErr("وصل الإشعار لجوالك، لكن الجوال أخفاه. افتح إعدادات الجوال ← الإشعارات ← المتصفح ← «فئات الإشعارات» (Notification categories)، وشغّل «المواقع» (Sites) وموقع حسبة تحتها، ثم جرّب مرة ثانية.");
    } catch { setErr("متصفحك رفض عرض الإشعار. تأكد أن الإشعارات مسموحة لهذا الموقع."); }
    finally { setBusy(false); }
  };
  return (
    <Card className="space-y-2 p-4" aria-label="إشعارات الجهاز">
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">إشعارات على هذا الجهاز</span>
          <span className="block text-xs text-ink-500">رسائل المحادثة والإشارة لك والإعلانات، حتى والتطبيق مغلق.</span>
        </span>
        {state === "on" || state === "off" ? (
          <Button size="sm" variant={state === "on" ? "secondary" : "primary"} disabled={busy} onClick={() => void toggle()}>{busy ? "لحظة…" : state === "on" ? "إيقاف" : "تفعيل"}</Button>
        ) : null}
      </div>
      {state === "on" && (
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <p className="text-xs font-semibold text-save-600">مفعّلة على هذا الجهاز</p>
          <button type="button" className="press min-h-11 text-sm font-semibold text-teal-700 underline" disabled={busy} onClick={() => void test()}>أرسل إشعارًا تجريبيًا</button>
        </div>
      )}
      {note && <p role="status" className="rounded-xl bg-sand-100 p-3 text-sm leading-relaxed text-ink-900">{note}</p>}
      {ask && (
        <div role="status" className="space-y-3 rounded-xl bg-sand-100 p-3 text-sm leading-relaxed text-ink-900">
          <p>{ask === "push" ? "المتصفح استلم الإشعار. اسحب من أعلى الشاشة: هل تشوفه في القائمة؟" : "أرسلنا إشعارًا مبسّطًا. اسحب من أعلى الشاشة: هل ظهر؟"}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" variant="secondary" onClick={() => void answer(true)}>ظهر</Button>
            <Button size="sm" variant="secondary" onClick={() => void answer(false)}>ما ظهر</Button>
          </div>
        </div>
      )}
      {state === "on" && android && (
        <details className="text-sm text-ink-700">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-teal-700">لا يظهر الإشعار؟</summary>
          <p className="text-xs leading-relaxed">اسحب من أعلى الشاشة، فأندرويد يضع إشعارات المواقع في القائمة. إن لم تجده فيها:</p>
          <ol className="mt-1 list-decimal space-y-1 ps-5 text-xs leading-relaxed">
            <li>افتح إعدادات الجوال، ثم الإشعارات، ثم المتصفح.</li>
            <li>اضغط «فئات الإشعارات» (Notification categories)، وشغّل «المواقع» (Sites) وتحتها <bdi dir="ltr" translate="no">qatta.allinlingo.com</bdi></li>
            <li>ليظهر فوق الشاشة أيضًا، اضغط اسم الموقع وفعّل «العرض كنافذة منبثقة» (Show as pop-up).</li>
          </ol>
        </details>
      )}
      {state === "denied" && <p className="text-xs text-over-600">{app ? "الإشعارات مقفلة لتطبيق حسبة. افتح إعدادات الجوال ← التطبيقات ← حسبة ← الإشعارات، وفعّلها." : "الإشعارات محظورة لهذا الموقع. فعّلها من إعدادات المتصفح ثم ارجع هنا."}</p>}
      {state === "unsupported" && <p className="text-xs text-ink-500">هذا المتصفح لا يدعم الإشعارات. في آيفون: أضف حسبة للشاشة الرئيسية ثم افتحها من الأيقونة.</p>}
      {err && <p role="alert" className="rounded-xl bg-over-600/10 p-3 text-sm leading-relaxed text-over-600">{err}</p>}
    </Card>
  );
}

/** تشغيل وإيقاف كل نوع من التنبيهات */
function AlertSettings({ cloud }: { cloud: boolean }) {
  const prefs = useAlertPrefs();
  return (
    <div className="space-y-3">
      {cloud && <DevicePush />}
      <Card className="divide-y divide-sand-100 overflow-hidden">
        {ALERT_KINDS.map((k) => (
          <label key={k.id} className="flex cursor-pointer items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{k.label}</span>
              <span className="block text-xs text-ink-500">{k.hint}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="size-5 shrink-0 accent-teal-700"
              checked={prefs[k.id]}
              onChange={(e) => writeAlertPrefs({ ...prefs, [k.id]: e.target.checked })}
            />
          </label>
        ))}
      </Card>
      <p className="text-xs leading-relaxed text-ink-500">يظهر كل تنبيه في سطر الحدث أو المشروع نفسه. الإعداد محفوظ على هذا الجهاز.</p>
    </div>
  );
}

/** ضمانات قريبة الانتهاء من الفواتير المحفوظة على هذا الجهاز (لا يُنشئ قاعدتها إن لم توجد) */
function useWarranties(owner: string): WarrantyAlert[] {
  const [list, setList] = useState<WarrantyAlert[]>([]);
  useEffect(() => {
    if (!owner || typeof indexedDB === "undefined" || window.sessionStorage.getItem("qatta-demo") === "1") return;
    let live = true;
    void (async () => {
      const name = "hasba-bills-v1:" + owner;
      if (typeof indexedDB.databases === "function" && !(await indexedDB.databases()).some((d) => d.name === name)) return;
      const bills = await import("@/lib/bills");
      const db = await bills.openArchive(owner);
      try {
        const rows = await bills.list(db);
        if (live) setList(warrantyAlerts(rows, bills.localDay()));
      } finally {
        db.close();
      }
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [owner]);
  return list;
}

const NO_PROJECTS: EventSummary[] = [];
// ضمانات العقود تتغير نادرًا: طلب واحد يكفي عشر دقائق
let contractRows: { owner: string; at: number; rows: Parameters<typeof contractWarranties>[0] } | null = null;

/** ضمانات العقود المسجلة في ملفات المشاريع وتنتهي قريبًا */
function useContractWarranties(owner: string, projects: EventSummary[]): ContractWarranty[] {
  const [rows, setRows] = useState(() => (contractRows?.owner === owner ? contractRows.rows : []));
  const any = projects.length > 0;
  useEffect(() => {
    const db = getSupabase();
    if (!any || !db || (contractRows?.owner === owner && isFresh(contractRows.at, Date.now(), 600_000))) return;
    let live = true;
    const from = isoLocal(new Date());
    const to = isoLocal(new Date(Date.now() + WARRANTY_WINDOW_DAYS * 86400000));
    void db.from("project_records").select("id,event_id,title,contractor,warranty").in("kind", ["contract", "proof"]).gte("warranty", from).lte("warranty", to).order("warranty").limit(50).then(({ data }) => {
      if (!data) return;
      contractRows = { owner, at: Date.now(), rows: data };
      if (live) setRows(data);
    }, () => undefined);
    return () => {
      live = false;
    };
  }, [owner, any]);
  return contractWarranties(rows, new Set(projects.map((p) => p.id)), isoLocal(new Date()));
}

/** ضمانات قريبة الانتهاء: من الفواتير في كل الأقسام، ومن عقود المشاريع في قسم المشاريع */
function WarrantyCard({ owner, openBills, projects, onOpen }: { owner: string; openBills: () => void; projects: EventSummary[]; onOpen: (id: string) => void }) {
  const prefs = useAlertPrefs();
  const contracts = useContractWarranties(owner, projects);
  const warranties = [
    ...contracts.map((c) => ({ key: c.id, days: c.days, until: c.until, name: c.title, by: [c.contractor, projects.find((p) => p.id === c.eventId)?.name].filter(Boolean).join(" · "), open: () => onOpen(c.eventId) })),
    ...useWarranties(owner).map((w) => ({ key: w.billId + w.product + w.until, days: w.days, until: w.until, name: w.product, by: w.vendor, open: openBills })),
  ].filter(() => prefs.warranty).sort((a, b) => a.days - b.days);
  if (!warranties.length) return null;
  const wShown = warranties.slice(0, 4);
  return (
    <section aria-label="تنبيهات مالية" className="rounded-2xl border border-saffron-500/40 bg-saffron-100/70 p-3">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-bold text-saffron-800">
        <Icon name="bell" size={16} /> تنبيهات ({warranties.length})
      </h2>
      <ul className="divide-y divide-saffron-500/20">
        {wShown.map((w) => (
          <li key={w.key}>
            <button type="button" onClick={() => { w.open(); window.scrollTo(0, 0); }} className="press flex min-h-11 w-full items-center justify-between gap-3 py-2 text-start text-sm">
              <span className="min-w-0">
                <b className="block text-saffron-800">{w.days === 0 ? "ينتهي الضمان اليوم" : `ينتهي الضمان بعد ${w.days} ${w.days === 1 ? "يوم" : w.days <= 10 ? "أيام" : "يومًا"}`}</b>
                <span className="block truncate text-xs text-ink-700">{w.name}{w.by ? " · " + w.by : ""}</span>
              </span>
              <bdi className="num shrink-0 text-xs text-ink-700">{w.until}</bdi>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
