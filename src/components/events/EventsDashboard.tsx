"use client";
import { claimGift, creationKind, loadPoints } from "@/lib/points";
import { usePoints } from "@/lib/usePoints";
import { PointsCost, PointsLeft, PointsPanel } from "../points/Points";
import { ask, tell, askText } from "@/lib/dialog";

import dynamic from "next/dynamic";
import { LightLogo } from "@/components/brand/LightLogo";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type ReactNode } from "react";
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
import { dateRange, shortDate } from "@/lib/dateRange";
import { Badge, Button, canAutoFocus, Card, EmptyState, Field, Segmented, Select, Sheet, TextInput, cx, DeleteIcon } from "../ui";
import { isoLocal } from "@/lib/quickDates";
import { finishedByItself, isFinished } from "@/lib/finished";
import { listTabOf, openingTab, type ListTab } from "@/lib/listTabs";
import { NotificationsBell } from "../talk/NotificationsBell";
import { useAlertPrefs, WarrantyList } from "../bills/WarrantyNotices";
import type { TalkFocus } from "@/lib/talkCore";
import { FeedbackForm } from "../talk/FeedbackForm";
import { Glyph, Icon, IconChip, type IconName } from "../Icon";
import { GlassTabs } from "../GlassTabs";
import { NavBar } from "../NavBar";
import { DEFAULT_SHORTCUTS, SHORTCUTS_EVENT, SHORTCUT_KEYS, loadAddScope, loadShortcuts, orderDestinations, saveAddScope, saveShortcuts, type AddScope, type ShortcutKey } from "@/lib/addShortcuts";
import { reducedMotion } from "../motion";
import { AddChooser } from "./AddChooser";
import { EventItem, stagesOf, useDetails, type Details, type RowFace } from "./EventItem";
import { startQuickAdd, type QuickStart } from "@/lib/quickAdd";
import { BigMoney, Chevron, Scene, SubTabs, Tiles, type Tile, TOP_SLOT } from "../Scene";
import { toLatinDigits } from "@/lib/phone";
import type { OtpAuth } from "@/lib/storage";
import { SmsCode } from "../auth/SmsCode";
import { smsLoginEnabled } from "@/lib/smsFlag";
import { alertsByEvent, contractWarranties, dashboardAlerts, WARRANTY_WINDOW_DAYS, type Alert, type ContractWarranty } from "@/lib/alerts";
import { Vista } from "../visual/Vista";
import { residents, shopLights, tripCities, tripHotels, tripPlace, vistaOf } from "@/lib/vista";
import { afterBack } from "@/lib/backStack";
import { useBackStep } from "@/lib/useBackStep";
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
import { PLAN_ADD_EVENT, requestPlanAdd } from "@/components/plan/planEvents";
import { PulseView, usePulse, type PulseTarget } from "../pulse/PulseView";
import { ActiveAccounts, RecentOps, type QuickAction } from "../pulse/HomeBlocks";
import { AddFan } from "../pulse/AddFan";
import { Companion, CompanionSetting, useCompanionPrefs, type CompanionAction } from "../companion/Companion";
import { companionMood, movesOf, newlySettled, readMoves, writeMoves } from "@/lib/companion";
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


export type DashboardSection = "pulse" | "events" | "projects" | "home";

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
  onCreate: (input: NewEventInput) => Promise<boolean>;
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
  // «نظرة عامة»: نبض حِسبة، أول ما يفتح التطبيق
  const isPulse = section === "pulse";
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
  const showList = (!isHome && !isPulse) || shared;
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
  const isEvents = !isHome && !projects && !isPulse;
  // الأحداث المنتهية في تبويبها مع ما فات موعده وباقي حسابه. وفي غيرها تبقى مطوية آخر القائمة
  const ended = isEvents && tab === "second";
  const listed = live.filter((e) => listTabOf(e, today) === tab);
  const finished = visibleEvents.filter((e) => isFinished(e, today) && (isEvents ? ended : listTabOf(e, today) === tab));
  // النوع اللي ننشئه الحين، و«اختيار» لما يكون الزر في الشهري (مصروف البيت)
  const [creating, setCreating] = useState<NewKind | "pick" | null>(null);
  const [account, setAccount] = useState<AccountView | null>(null);
  // اختصارات أيقونة التطبيق: ?new=event|project|monthly يفتح نموذج الإنشاء مباشرة
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const k = q.get("new");
    // من رسالة الإيميل أو إشعار الجهاز: ملاحظات المستخدم والردود عليها
    if (q.get("open") === "feedback" && mode === "cloud") {
      q.delete("open");
      history.replaceState(history.state, "", window.location.pathname + (q.size ? "?" + q : "") + window.location.hash);
      return setAccount("replies");
    }
    if (q.get("open") === "points" && mode === "cloud") {
      q.delete("open");
      history.replaceState(history.state, "", window.location.pathname + (q.size ? "?" + q : "") + window.location.hash);
      return setAccount("points");
    }
    if (k !== "event" && k !== "project" && k !== "monthly") return;
    q.delete("new");
    const rest = q.toString();
    history.replaceState(history.state, "", window.location.pathname + (rest ? "?" + rest : "") + window.location.hash);
    setCreating(k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const showFinished = finished.length > 0 && (ended || openFinished || !listed.length);
  // المشهد أعلى الصفحة يعرض العنصر المختار من القائمة الظاهرة
  const pool = showFinished ? [...listed, ...finished] : listed;
  const [picked, setPicked] = useState<Partial<Record<NewKind, string>>>(() => ({ ...lastFocus }));
  const pickedAt = pool.findIndex((e) => e.id === picked[listKind]);
  const at = pickedAt >= 0 ? pickedAt : focusIndex(listed.length ? listed : pool, today);
  const cur = pool[at] ?? null;
  const pick = (id: string) => {
    lastFocus[listKind] = id;
    setPicked((x) => ({ ...x, [listKind]: id }));
  };
  // اللف في المشهد يطلّع بطاقة المختار أول القائمة. والاختيار من القائمة نفسها لا يغيّر ترتيبها
  const [lifted, setLifted] = useState<Partial<Record<NewKind, string>>>({});
  const step = (by: number) => {
    const { id } = pool[(at + by + pool.length) % pool.length];
    setDestId(null);
    tops.current = new Map(rows().map((li) => [li, li.offsetTop]));
    setLifted((x) => ({ ...x, [listKind]: id }));
    pick(id);
  };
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
  // المنتهي يترتب وحده (lib/finished) ويبقى مطويًا آخر القائمة
  const finishedLabel = projects ? "المكتملة" : shared ? "المتوقفة" : "المنتهية";
  const count = (t: ListTab) =>
    isEvents && t === "second" ? visibleEvents.filter((e) => isFinished(e, today) || listTabOf(e, today) === t).length : live.filter((e) => listTabOf(e, today) === t).length;
  const listTabs = (["first", "second"] as const).map((key) => ({ key, label: count(key) ? `${tr(TAB_LABEL[listKind][key])} (${count(key)})` : TAB_LABEL[listKind][key] }));
  const toolsOf = (e: EventSummary) => ({
    onDelete: e.isOwner && onDeleteEvent ? () => void askDelete(e) : undefined,
    onMore: e.isOwner && ((onDuplicate && e.type !== "monthly" && e.type !== "project") || (onRestore && e.archivedAt && !finishedByItself(e, today))) ? () => setActionsFor(e) : undefined,
  });
  // المختار من القائمة يبقى تحت الإصبع ويتفتح في مكانه (يتغير المشهد أعلى الصفحة دون أن نصعد إليه)، والضغط عليه ثانية يفتحه
  const listRef = useRef<HTMLElement>(null);
  const tapped = useRef<{ id: string; top: number } | null>(null);
  const rows = () => [...(listRef.current?.querySelectorAll<HTMLElement>(".ev") ?? [])];
  const rowEl = (id: string) => rows().find((li) => li.dataset.ev === id);
  // السطور تنزلق إلى أماكنها الجديدة بعد اللف
  const tops = useRef<Map<HTMLElement, number> | null>(null);
  useLayoutEffect(() => {
    const was = tops.current;
    tops.current = null;
    if (!was || reducedMotion()) return;
    rows().forEach((li) => {
      const by = (was.get(li) ?? li.offsetTop) - li.offsetTop;
      if (Math.abs(by) > 2) li.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: 460, easing: "cubic-bezier(0.3, 0.9, 0.3, 1)" });
    });
  }, [cur?.id]);
  const show = (e: EventSummary) => {
    const li = rowEl(e.id);
    tapped.current = li ? { id: e.id, top: li.getBoundingClientRect().top } : null;
    pick(e.id);
  };
  useLayoutEffect(() => {
    const was = tapped.current;
    tapped.current = null;
    const li = was && was.id === cur?.id ? rowEl(was.id) : null;
    if (!was || !li) return;
    // السابق انطوى فوقه فارتفع: نعيده مكانه، ثم نكمل إظهاره إن غطّى الشريط آخره
    window.scrollBy({ top: li.getBoundingClientRect().top - was.top, behavior: "instant" });
    const r = li.getBoundingClientRect();
    const more = Math.min(r.bottom - (window.innerHeight - 112), r.top - 16);
    if (more > 0) window.scrollBy({ top: more, behavior: reducedMotion() ? "instant" : "smooth" });
  }, [cur?.id]);
  const details = useDetails(showList && !loading ? cur : null, loadBundle);
  const rowOf = (e: EventSummary, i: number) => (
    <EventItem
      key={e.id} e={e} at={i} on={e.id === cur?.id} first={e.id === lifted[listKind]} me={profile} details={details} tone={SPINE[e.type]} face={rowFace(e, today, flags.get(e.id))}
      onPick={() => show(e)} onOpen={() => openOne(e.id)}
      onBills={projects && openProjectBills && !e.projectStats?.restricted ? () => { pick(e.id); openProjectBills(e.id); window.scrollTo(0, 0); } : undefined}
      {...toolsOf(e)}
    />
  );
  const face = showList && !loading && cur ? sceneFace(cur) : null;
  const scene = showList && !failed && (loading || visibleEvents.length > 0) && (
    face
      ? <EventScene e={cur!} face={face} details={details} today={today} onOpen={() => openOne(cur!.id)} onStep={pool.length > 1 ? step : undefined} />
      : <Scene of="none" vista={<Vista kind={projects ? "build" : shared ? "flat" : "trip"} />} name={loading ? undefined : TAB_EMPTY[listKind][tab].title} label={projects && tab === "second" ? "صافي هذا الشهر" : "المتبقي من الميزانية"} value={loading ? "…" : "—"} />
  );
  const tiles = face?.tiles ?? (projects && tab === "second" ? RUN_TILES : FOCUS_TILES).map((label) => ({ label, value: loading ? "…" : "—" }));
  // دفعات عناصر التبويب الظاهر وحده بمواعيدها، الأقرب أولًا
  const pays = showList && !loading ? listed.flatMap((e) => (e.pays ?? []).map((p) => ({ ...p, e }))).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8) : [];
  // زر + يضيف مصروفًا للعنصر المختار، أو ينشئ جديدًا إن لم يوجد. الوجهة ظاهرة في ورقة الإضافة ويقدر يغيّرها قبل الحفظ
  const pulse = usePulse(profile, events, today);
  // «إضافة مصروف»: كل الوجهات وعناصر الصفحة الحالية أول، أو الصفحة وحدها لو اختارها من حسابي
  const [addScope, setAddScope] = useState<AddScope>("all");
  const [shortcuts, setShortcuts] = useState<ShortcutKey[]>(DEFAULT_SHORTCUTS);
  useEffect(() => {
    const sync = () => { setAddScope(loadAddScope()); setShortcuts(loadShortcuts()); };
    sync();
    window.addEventListener(SHORTCUTS_EVENT, sync);
    return () => window.removeEventListener(SHORTCUTS_EVENT, sync);
  }, []);
  const open_ = (e: EventSummary) => !isFinished(e, today) && !e.projectStats?.restricted;
  const pageOnly = !isPulse && addScope === "page";
  const destPool = loading || failed ? [] : pageOnly ? visibleEvents.filter(open_) : orderDestinations(events.filter(open_), isPulse ? null : visibleEvents);
  const hereIds = new Set(isPulse || pageOnly ? [] : visibleEvents.map((e) => e.id));
  const houseDest = (isPulse || !pageOnly) && mode === "cloud" && !demoMode();
  const [destId, setDestId] = useState<string | null>(null);
  const fallback = isPulse ? destPool[0] ?? null : showList && cur && !cur.projectStats?.restricted && !isFinished(cur, today) ? cur : destPool[0] ?? null;
  const addTo = (isPulse || showList) ? destPool.find((e) => e.id === destId) ?? fallback : null;
  const [quick, setQuick] = useState(false);
  const openQuick = () => { setDestId(null); setQuick(true); };
  const addInto = (q: DistributiveOmit<QuickStart, "eventId">) => {
    if (!addTo) return;
    setQuick(false);
    startQuickAdd({ ...q, eventId: addTo.id });
    openOne(addTo.id);
  };
  // «حسابي» قسم مثل غيره: نفس الرأس والمشهد والشريط السفلي، وصفحاته الداخلية تفتح في مكانها
  const goAccount = (v: AccountView | null) => {
    setAccount(v);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const goSection = (to: DashboardSection) => {
    if (account) goAccount(null);
    onSectionChange(to);
  };
  // ما يفتح صفحة لها خطوة رجوع ينتظر حتى تنشال خطوة «حسابي»
  const leaveAccount = (then: () => void) => {
    if (!account) return then();
    setAccount(null);
    void afterBack().then(then);
  };
  const countOf = (kind: NewKind) => (loading ? "…" : events.filter((e) => (e.type === "project" || e.type === "monthly" ? e.type : "event") === kind).length);
  const title = account ? ACCOUNT_TITLES[account] : isPulse ? "نظرة عامة" : isHome ? "الشهري" : projects ? "المشاريع" : "الأحداث";
  // التحليل الذكي يُفتح من النظرة العامة: الرجوع منه يرجع لها لا لقائمة «حسابي»
  const [insightsFromPulse, setInsightsFromPulse] = useState(false);
  const pulseGo = (to: PulseTarget) => {
    if (to.to === "event") openOne(to.id);
    else if (to.to === "bills") { openBills(); window.scrollTo(0, 0); }
    else if (to.to === "house") { pickMonthlyTab("house"); goSection("home"); }
    else if (to.to === "shared") { pickMonthlyTab("shared"); goSection("home"); }
    else { setInsightsFromPulse(true); goAccount("insights"); }
  };
  // مروحة زر +: مكان الزر عشان تطلع حوله
  const [fan, setFan] = useState<DOMRect | null>(null);
  /** قوائم الجوال: حساباتي (الأحداث والمشاريع والشهري) والمزيد */
  const [phoneSheet, setPhoneSheet] = useState<"accounts" | "more" | null>(null);
  const closeFan = useCallback(() => setFan(null), []);
  const addSpend = () => (account ? setCreating("pick") : isPulse || showList ? (addTo || houseDest ? openQuick() : setCreating(isPulse ? "pick" : listKind)) : mode === "cloud" || demoMode() ? window.dispatchEvent(new Event(PLAN_ADD_EVENT)) : setCreating("pick"));
  // الإجراءات السريعة: نفس ما يسويه زر + والرفيق
  const quickGo = (a: QuickAction) => {
    if (a === "spend") return addTo || houseDest ? openQuick() : setCreating("pick");
    if (a === "bill") { openBills(); window.scrollTo(0, 0); return; }
    setCreating(a);
  };
  // رفيق حِسبة: حالته من النبض والتحويلات الحقيقية
  const [buddyPrefs, setBuddyPrefs] = useCompanionPrefs();
  const [greeting, setGreeting] = useState(() => typeof window !== "undefined" && !window.sessionStorage.getItem("hisba-hello"));
  useEffect(() => {
    if (!greeting) return;
    const t = setTimeout(() => { setGreeting(false); try { window.sessionStorage.setItem("hisba-hello", "1"); } catch { /* */ } }, 4000);
    return () => clearTimeout(t);
  }, [greeting]);
  const [settled, setSettled] = useState<EventSummary[]>([]);
  useEffect(() => {
    if (loading || failed) return;
    const before = readMoves(profile.id);
    const done = newlySettled(before, events);
    writeMoves(profile.id, movesOf(events));
    if (!done.length) return;
    setSettled(done);
    const t = setTimeout(() => setSettled([]), 9000);
    return () => clearTimeout(t);
  }, [events, loading, failed, profile.id]);
  const mood = companionMood({ loading, greeting, celebrate: settled.length > 0, items: pulse.items });
  const buddyLine = mood === "think" ? "نجمع الأرقام…"
    : mood === "success" ? <><span>تسوّت</span> «<span translate="no">{settled[0]?.name}</span>». <span>الحسابات صافية.</span></>
    : mood === "nudge" ? <><span>فيه شي متأخر أو متجاوز يحتاج نظرة.</span> <span>شوفه في النظرة العامة.</span></>
    : mood === "attention" ? <><span>عندك</span> <span className="num">{pulse.urgent}</span> <span>{pulse.urgent === 1 ? "أمر يحتاج انتباهك." : "أمور تحتاج انتباهك."}</span></>
    : "كل شي تمام الحين.";
  const liveCount = (kind: NewKind) => events.filter((e) => (e.type === "project" || e.type === "monthly" ? e.type : "event") === kind && !isFinished(e, today)).length;

  return (
    <div className="dash screen-back mx-auto min-h-dvh max-w-6xl">
      <header data-over={(!account && face?.over) || undefined} data-scene={isPulse ? "pulse" : isHome ? "home" : projects ? "projects" : "events"} className="hero-live hero-main relative overflow-hidden rounded-b-[32px] text-white">
        <span aria-hidden className="aurora"><i /><i /><i /></span>
        <h1 className="sr-only">{title}</h1>
        {/* الشعار أول السطر وينكتب بالنور كلما فُتح القسم، والفواتير والتنبيهات آخره */}
        <div className="safe-top relative">
          <div className="flex h-[70px] items-center justify-between px-4 pt-2">
            <span className="brand-spot"><LightLogo key={account ? "account" : section} /></span>
            <div className="flex items-center gap-1 min-[380px]:gap-1.5 min-[400px]:gap-2.5">
              <Companion mood={mood} line={buddyLine} prefs={buddyPrefs} setPrefs={setBuddyPrefs} actions={(() => {
                const all: CompanionAction[] = [
                { key: "pulse", label: "نبض حِسبة", icon: "grid", run: () => goSection("pulse") },
                { key: "add", label: "إضافة مصروف", icon: "plus", run: () => {
                  if (!events.some((e) => !isFinished(e, today) && !e.projectStats?.restricted) && !(mode === "cloud" && !demoMode())) return setCreating("pick");
                  if (account) goAccount(null);
                  if (!isPulse && !showList) onSectionChange("pulse");
                  openQuick();
                } },
                { key: "bill", label: "تصوير فاتورة", icon: "camera", run: () => leaveAccount(() => { openBills(); window.scrollTo(0, 0); }) },
                { key: "insights", label: "التحليل الذكي", icon: "spark", run: () => { setInsightsFromPulse(true); goAccount("insights"); } },
              
                  { key: "trip", label: "رحلة أو مناسبة", icon: "calendar", run: () => quickGo("event") },
                  { key: "project", label: "مشروع جديد", icon: "crane", run: () => quickGo("project") },
                  { key: "split", label: "قطة سريعة", icon: "coins", run: () => window.dispatchEvent(new Event(QUICK_SPLIT_EVENT)) },
                  { key: "house", label: "إضافة لمصروف البيت", icon: "moon", run: () => { pickMonthlyTab("house"); goSection("home"); requestPlanAdd(); } },
                ];
                // اقتراحات حسب الصفحة اللي أنت فيها
                const pick = account || isPulse ? ["pulse", "add", "bill", "insights"] : projects ? ["add", "project", "bill", "insights"] : isHome ? ["house", "bill", "insights", "pulse"] : ["add", "trip", "split", "bill"];
                return pick.map((k) => all.find((a) => a.key === k)!).filter(Boolean);
              })()} />
              <button type="button" onClick={() => leaveAccount(() => { openBills(); window.scrollTo(0, 0); })} className="head-pill press">
                <Icon name="receipt" size={19} /><span>فواتيري</span>
              </button>
              <button type="button" aria-current={account && !(account === "insights" && insightsFromPulse) ? "page" : undefined} onClick={() => goAccount(account === "menu" ? null : "menu")} className="head-pill press">
                <Icon name="user" size={19} /><span>حسابي</span>
              </button>
              {mode === "cloud" && <NotificationsBell userId={profile.id} onOpenEvent={(id, focus) => leaveAccount(() => onOpen(id, focus))} onOpenFeedback={() => goAccount("replies")} onOpenPoints={() => goAccount("points")} onOpenBills={() => leaveAccount(() => { openBills(); window.scrollTo(0, 0); })} />}
            </div>
          </div>
        </div>
        {/* صفحات «حسابي» الداخلية: المشهد يبقى بجانبها على الكمبيوتر فقط */}
        {account && (
          <div translate="no" className={cx(account !== "menu" && "hidden lg:block")}>
            <Scene
              of="account" vista={<Vista kind="month" />} icon={<Icon name="user" size={17} />} name={formatPhoneDisplay(profile.phoneNormalized)}
              label={tr("أهلًا")} value={profile.displayName.length > 22 ? profile.displayName.slice(0, 21).trimEnd() + "…" : profile.displayName}
              onOpen={() => goAccount("name")} openLabel={tr("تعديل")}
            />
          </div>
        )}
        {!account && scene}
        {!account && isPulse && (
          <Scene of="pulse" icon={<Icon name="user" size={17} />} name={firstName(profile.displayName)}
            // مشهد البيت يوحي بحالة ميزانية الشهر (أنواره من المتبقي) والقمر بأيام الشهر. بدون اختصارات هنا: الاختصارات يختارها المستخدم من «تخصيص»
            vista={<Vista kind="island" />}
            {...(pulse.house
              ? { label: tr("باقي من مصروف البيت هذا الشهر"), value: formatMoney(pulse.house.remaining, pulse.house.currency), over: pulse.house.remaining < 0, onOpen: () => pulseGo({ to: "house" }), openLabel: tr("التفاصيل") }
              : { label: tr("اليوم"), value: todayLabel() })} />
        )}
        {!account && isHome && !shared && <div id={TOP_SLOT.scene} className="scene-slot" />}
        {!account && showList && !loading && !failed && !visibleEvents.length && (
          <p className="lede relative max-w-[34ch] px-5 pb-4 pt-5 text-teal-100">
            {isHome
              ? "مصروف بيتك ومصاريفك المشتركة مع أهلك وربعك، شهراً بشهر."
              : projects
                ? "كل مشروع بمراحله وبنوده، والمصروف منه أول بأول."
                : "سفرة أو حفلة أو مناسبة: خطّط، وسجّل المدفوع، وقسّم بالعدل."}
          </p>
        )}
      </header>

      {account ? (
        <main className="pb-nav space-y-3 px-4 pt-3">
          <AccountBack onBack={() => { if (account === "insights" && insightsFromPulse) { setInsightsFromPulse(false); goAccount(null); } else goAccount(account === "menu" ? null : "menu"); }} />
          {account === "menu" ? (
            <>
              <Tiles className="on-edge" tiles={[{ label: "الأحداث", value: countOf("event") }, { label: "المشاريع", value: countOf("project") }, { label: "المشتركة", value: countOf("monthly") }]} />
              <AccountMenu
                onExport={onExport}
                onDeleteAccount={onDeleteAccount}
                isAdmin={isAdmin}
                canFeedback={mode === "cloud"}
                canSms={!!otp && smsLoginEnabled()}
                recovery={recovery}
                onPick={goAccount}
                onSignOut={() => {
                  setAccount(null);
                  onSignOut();
                }}
              />
            </>
          ) : (
            <section aria-label={ACCOUNT_TITLES[account]} className="rise space-y-3">
              <div className="flex items-center gap-3">
                <button type="button" aria-label={account === "insights" && insightsFromPulse ? "رجوع للنظرة العامة" : "رجوع لحسابي"} onClick={() => { if (account === "insights" && insightsFromPulse) { setInsightsFromPulse(false); goAccount(null); } else goAccount("menu"); }} className="month-step press"><Chevron to="start" /></button>
                <h2 className="text-lg font-bold text-ink-900">{ACCOUNT_TITLES[account]}</h2>
              </div>
              {account === "points" && <PointsPanel onPick={goAccount} />}
              {account === "alerts" && <AlertSettings cloud={mode === "cloud"} />}
              {account === "shortcuts" && <ShortcutSettings />}
              {account === "insights" && <InsightsPanel profile={profile} cloud={mode === "cloud"} events={events} loadBundle={loadBundle ?? ((id) => getStorage().getBundle(id))} />}
              {account !== "alerts" && account !== "insights" && (
                <Card className="p-4">
                  {account === "theme" && <ThemePicker />}
                  {account === "bio" && <BiometricSettings />}
                  {(account === "feedback" || account === "replies") && <FeedbackForm key={account} recovery={recovery} repliesFirst={account === "replies"} />}
                  {account === "password" && (
                    <ChangePasswordForm
                      onSubmit={onChangePassword}
                      otp={otp}
                      onDone={() => {
                        goAccount("menu");
                        onPasswordChanged?.();
                      }}
                    />
                  )}
                  {account === "email" && recovery && <RecoveryEmail recovery={recovery} owner={profile.id} />}
                  {account === "sms" && otp && <SmsLink otp={otp} phone={profile.phoneNormalized} />}
                  {account === "delete" && otp && onDeleteAccount && <DeleteAccount otp={otp} phone={profile.phoneNormalized} onDelete={onDeleteAccount} />}
                  {account === "name" && <RenameForm current={profile.displayName} onSubmit={onRename} onDone={() => goAccount("menu")} />}
                </Card>
              )}
            </section>
          )}
        </main>
      ) : (
      <main className="pb-nav space-y-3 px-4 pt-3">
        {isHome && !shared && <div id={TOP_SLOT.tiles} className="tiles-slot" />}
        {isPulse && (
          <Tiles className="on-edge" tiles={[
            { label: "أحداث جارية", value: loading ? "…" : liveCount("event") },
            { label: "مشاريع", value: loading ? "…" : liveCount("project") },
            { label: "تحتاج انتباهك", value: loading ? "…" : pulse.urgent, tone: pulse.items.some((i) => i.tone === "danger") ? "over" : undefined },
          ]} />
        )}
        {isPulse && failed && (
          <EmptyState art={<Mascot mood="hello" size={150} className="mx-auto" />} title="تعذّر تحميل القائمة">
            <p>بياناتك محفوظة. تحقق من الاتصال ثم أعد المحاولة.</p>
            <Button className="mx-auto mt-4 flex" onClick={onRetry}>إعادة المحاولة</Button>
          </EmptyState>
        )}
        {isPulse && !failed && !loading && events.length === 0 && (
          <EmptyState art={<Mascot mood="hello" size={150} className="mx-auto" />} title="هنا تشوف أهم شي أول">
            <p>الدفعات القادمة، والتحويلات، والميزانيات اللي قربت تخلص، كلها تطلع هنا أول ما تبدأ.</p>
            <Button className="mx-auto mt-4 flex" onClick={() => setCreating("pick")}><Icon name="plus" size={16} /> ابدأ بحدث أو مشروع</Button>
          </EmptyState>
        )}
        {isPulse && !failed && (loading || events.length > 0) && <PulseView pulse={pulse} hasData={events.length > 0} today={today} loading={loading} onGo={pulseGo} />}
        {isPulse && !failed && !loading && <ActiveAccounts events={events} today={today} onOpen={(id) => pulseGo({ to: "event", id })} />}
        {isPulse && !failed && !loading && <RecentOps events={events} loadBundle={loadBundle} onOpen={(id) => pulseGo({ to: "event", id })} />}
        {scene && <Tiles tiles={tiles} className="on-edge" />}
        {!isHome && !isPulse && !loading && !failed && visibleEvents.length > 0 && (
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
        {isHome && !shared && home}
        {shared && !failed && (loading || visibleEvents.length > 0) && (
          <SubTabs label="قائمة المصاريف المشتركة" tabs={listTabs} value={tab} onChange={pickTab} />
        )}
        {showList && loading && <MascotLoader compact />}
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
        {showList && (listed.length > 0 || (updating && visibleEvents.length > 0)) && (
          <section ref={listRef} aria-label={TAB_LABEL[listKind][tab]}>
            {updating && (
              <p role="status" className="mb-2 px-1 text-end text-xs font-semibold text-ink-500">
                {updating === "now" ? "جارٍ تحديث الأرقام…" : <button type="button" className="underline underline-offset-4" onClick={onRetry}>آخر نسخة محفوظة. تحديث</button>}
              </p>
            )}
            <ul className="ev-list">{listed.map(rowOf)}</ul>
          </section>
        )}
        {showList && !loading && finished.length > 0 && (
          <section aria-label={finishedLabel}>
            {!ended && (
              <button type="button" aria-expanded={showFinished} disabled={!listed.length} onClick={() => setOpenFinished((v) => !v)} className="flex min-h-11 w-full items-center justify-between px-1 text-sm font-semibold text-ink-700">
                <span>{finishedLabel} <span className="num text-ink-500">{finished.length}</span></span>
                {listed.length > 0 && <span aria-hidden className={cx("transition-transform", showFinished ? "rotate-90" : "-rotate-90")}><Chevron to="end" /></span>}
              </button>
            )}
            {showFinished && <ul className="ev-list">{finished.map((e, i) => rowOf(e, listed.length + i))}</ul>}
          </section>
        )}
        {pays.length > 0 && (
          <section aria-label="دفعات قادمة">
            <h2 className="mb-2.5 mt-5 px-1 text-lg font-bold text-ink-900">دفعات قادمة</h2>
            <ul className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1">
              {pays.map((p, i) => (
                <li key={p.e.id + i} className="pay">
                  <button type="button" onClick={() => openOne(p.e.id)} className="press block h-full w-full p-3.5 text-start">
                    <span className="block truncate text-xs text-ink-500" translate="no">{p.e.name}</span>
                    <b className="block text-xl leading-8 text-ink-900"><span className="num"><BigMoney text={formatMoney(p.amount, p.e.baseCurrency)} /></span></b>
                    <span className="flex gap-1 text-xs text-ink-700"><span className="truncate" translate="no">{p.title}</span><span className="shrink-0"><span aria-hidden>· </span>{shortDate(p.date, today)}</span></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {projects && projectsTop}
        {projects && showList && !loading && mode === "cloud" && <ContractCard owner={profile.id} projects={live} onOpen={onOpen} />}
        {mode === "local" && (
          <p className="pt-2 text-center text-xs text-ink-500">الوضع المحلي: البيانات محفوظة على هذا الجهاز فقط.</p>
        )}
      </main>
      )}

      <NavBar
        items={[
          { key: "pulse", label: "نظرة عامة", icon: "grid", active: !account && isPulse, onClick: () => goSection("pulse") },
          { key: "events", label: "الأحداث", icon: "party", active: !account && section === "events", onClick: () => goSection("events") },
          { key: "projects", label: "المشاريع", icon: "crane", active: !account && projects, onClick: () => goSection("projects") },
          { key: "home", label: "الشهري", icon: "moon", active: !account && isHome, onClick: () => goSection("home") },
        ]}
        phone={[
          { key: "pulse", label: "الرئيسية", icon: "grid", active: !account && isPulse, onClick: () => goSection("pulse") },
          { key: "accounts", label: "حساباتي", icon: "party", active: !account && !isPulse, onClick: () => setPhoneSheet("accounts") },
          { key: "bills", label: "فواتيري", icon: "receipt", onClick: () => leaveAccount(() => { openBills(); window.scrollTo(0, 0); }) },
          { key: "more", label: "المزيد", icon: "user", active: !!account, onClick: () => setPhoneSheet("more") },
        ]}
        rail={[
          { key: "bills", label: "فواتيري", icon: "receipt", onClick: () => leaveAccount(() => { openBills(); window.scrollTo(0, 0); }) },
          { key: "insights", label: "التحليل الذكي", icon: "spark", active: account === "insights", onClick: () => { setInsightsFromPulse(false); goAccount("insights"); } },
          { key: "account", label: "حسابي", icon: "user", active: !!account && account !== "insights", onClick: () => goAccount("menu") },
        ]}
        add={{
          open: quick || !!creating || !!fan,
          label: account ? "إضافة جديد" : isPulse ? (addTo ? "إضافة مصروف" : "إضافة جديد") : showList ? (addTo ? "إضافة مصروف" : NEW_LABEL[listKind]) : "إضافة لمصروف البيت",
          // داخل مصروف البيت: الزر يضيف سطرًا للشهر نفسه، لا حدثًا أو مشروعًا جديدًا
          // الزر يفتح مروحة الاختصارات، و«إضافة مصروف» فيها يسوي نفس ما كان يسويه الزر
          onClick: () => { if (fan) return setFan(null); setFan(document.querySelector<HTMLElement>(".nav-add")?.getBoundingClientRect() ?? null); },
        }}
      />

      <Sheet open={!!phoneSheet} onClose={() => setPhoneSheet(null)} title={phoneSheet === "more" ? "المزيد" : "حساباتي"}>
        <div className="grid gap-2">
          {(phoneSheet === "more"
            ? [
                { key: "insights", label: "التحليل الذكي", icon: "spark" as const, run: () => { setInsightsFromPulse(false); goAccount("insights"); } },
                { key: "account", label: "حسابي", icon: "user" as const, run: () => goAccount("menu") },
              ]
            : [
                { key: "events", label: "الأحداث", icon: "party" as const, run: () => goSection("events") },
                { key: "projects", label: "المشاريع", icon: "crane" as const, run: () => goSection("projects") },
                { key: "home", label: "الشهري", icon: "moon" as const, run: () => goSection("home") },
              ]
          ).map((x) => (
            <button key={x.key} type="button" onClick={() => { setPhoneSheet(null); x.run(); }} className="press flex min-h-12 items-center gap-3 rounded-2xl bg-surface px-4 text-start font-semibold">
              <Icon name={x.icon} size={20} />{x.label}
            </button>
          ))}
        </div>
      </Sheet>

      <AddFan open={!!fan} anchor={fan} onClose={closeFan} items={shortcuts.map((k, i) => {
        const size = (["big", "mid", "mid", "small"] as const)[i];
        const S: Record<ShortcutKey, { label: string; icon: IconName; color: string; run: () => void }> = {
          spend: { label: isHome && !showList ? "إضافة لمصروف البيت" : "إضافة مصروف", icon: "plus", color: "#ffbd6b", run: addSpend },
          bill: { label: "تصوير فاتورة", icon: "camera", color: "#ff7e5f", run: () => quickGo("bill") },
          event: { label: "رحلة أو مناسبة", icon: "calendar", color: "#45dea6", run: () => quickGo("event") },
          project: { label: "مشروع جديد", icon: "crane", color: "#8fb3ff", run: () => quickGo("project") },
          house: { label: "إضافة لمصروف البيت", icon: "moon", color: "#f5a3c7", run: () => { if (mode === "cloud" || demoMode()) { pickMonthlyTab("house"); goSection("home"); requestPlanAdd(); } else setCreating("pick"); } },
          bills: { label: "فواتيري", icon: "receipt", color: "#ffd27a", run: () => leaveAccount(() => { openBills(); window.scrollTo(0, 0); }) },
          split: { label: "قطة سريعة", icon: "coins", color: "#7ee0ff", run: () => window.dispatchEvent(new Event(QUICK_SPLIT_EVENT)) },
          scan: { label: "امسح رمز QR", icon: "qr", color: "#c7b3ff", run: () => window.dispatchEvent(new Event(SCAN_EVENT)) },
        };
        return { key: k, size, ...S[k] };
      })} />

      {/* المصروف يُضاف في العنصر الظاهر في البطاقة. نفتحه ونكمل فيه بنفس نماذجه وحفظه */}
      <AddChooser
        open={quick && (!!addTo || houseDest)}
        onClose={() => setQuick(false)}
        title={addTo ? <>إضافة مصروف إلى <span className="text-teal-700" translate="no">{addTo.name}</span></> : "إضافة مصروف"}
        currency={addTo?.baseCurrency ?? homeCurrency()}
        destinations={[
          ...destPool.map((e) => ({ id: e.id, label: e.name, kind: e.type === "project" ? "مشروع" : e.type === "monthly" ? "مصروف مشترك" : "حدث", ...(hereIds.size ? { group: hereIds.has(e.id) ? "في هذه الصفحة" : "الباقي" } : {}) })),
          ...(houseDest ? [{ id: "house", label: tr("مصروف البيت"), kind: "الشهري", ...(hereIds.size ? { group: "الباقي" } : {}) }] : []),
        ]}
        destination={addTo?.id ?? "house"}
        onDestination={(id) => {
          if (id !== "house") return setDestId(id);
          setQuick(false);
          pickMonthlyTab("house");
          goSection("home");
          requestPlanAdd();
        }}
        newLabel={isPulse ? "إضافة جديد" : NEW_LABEL[listKind]}
        onNew={() => { setQuick(false); setCreating(isPulse ? "pick" : listKind); }}
        onManual={(amount, title) => addInto({ kind: "manual", amount, title })}
        onIncome={addTo?.type === "project" && !addTo.projectStats?.restricted ? (amount, title) => addInto({ kind: "income", amount, title }) : undefined}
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
            onSubmit={async (input) => {
              if (!(await onCreate(input))) return;
              if (input.type === "project") lastTab.project = input.running ? "second" : "first";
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
  event: { first: "الحالية", second: "المنتهية" },
  monthly: { first: "أديرها", second: "أشارك فيها" },
};
const TAB_EMPTY: Record<NewKind, Record<ListTab, { title: string; body: string }>> = {
  project: {
    first: { title: "لا مشاريع تحت التنفيذ", body: "المشروع الذي ما زال يُبنى أو يُجهَّز يظهر هنا بمراحله وميزانيته." },
    second: { title: "لا مشاريع قائمة", body: "المشروع الذي يشتغل يظهر هنا بدخله ومصاريفه وصافيه كل شهر. ومشروعك الحالي ينتقل إلى هنا وحده إذا بدأت تسجيل دخله." },
  },
  event: {
    first: { title: "لا أحداث حالية", body: "الأحداث القادمة والجارية تظهر هنا." },
    second: { title: "لا أحداث منتهية", body: "الحدث الذي فات موعده ينتقل إلى هنا وحده، ومعه ما بقي عليه من دفعات أو تحويلات." },
  },
  monthly: {
    first: { title: "لا مصاريف تديرها", body: "المصاريف المشتركة التي أنشأتها أنت تظهر هنا." },
    second: { title: "لا مصاريف تشارك فيها", body: "المصاريف التي أضافك لها غيرك تظهر هنا." },
  },
};
const RUN_TILES = ["دخل الشهر", "مصاريف الشهر", "الصافي الكلي"];
const FOCUS_TILES = ["الميزانية", "المصروف", "المشاركون"];

interface SceneFace { label: string; value: string; over: boolean; pct: number; tiles: Tile[] }

/** أرقام المشهد والمربعات تحته */
function sceneFace(e: EventSummary): SceneFace {
  const st = e.projectStats;
  const run = e.running;
  const f = run ? runningFigure(run) : focusFigure(e);
  const over = f.kind === "over";
  const amount = (v: number) => formatAmount(v, e.baseCurrency);
  // من لا يرى المبالغ يرى إنجاز مهامه فقط
  if (st?.restricted)
    return { label: "إنجاز مهامي", value: `${st.progress}٪`, over: false, pct: st.progress, tiles: [{ label: "مهامي", value: st.mine.length }, { label: "متأخرة", value: st.late }, { label: "بانتظار الاعتماد", value: st.review }] };
  return {
    label: run ? (run.net < 0 ? "خسارة هذا الشهر" : "صافي هذا الشهر") : over ? "فوق الميزانية" : f.kind === "left" ? "المتبقي من الميزانية" : "المصروف حتى الآن",
    value: formatMoney(f.amount, e.baseCurrency),
    over,
    pct: run || e.plannedTotal > 0 ? f.pct : 50,
    tiles: run
      ? [{ label: "دخل الشهر", value: amount(run.income) }, { label: "مصاريف الشهر", value: amount(run.expenses) }, { label: "الصافي الكلي", value: <bdi dir="ltr">{amount(run.totalNet)}</bdi> }]
      : [{ label: FOCUS_TILES[0], value: e.plannedTotal > 0 ? amount(e.plannedTotal) : "—" }, { label: FOCUS_TILES[1], value: amount(e.actualTotal), tone: over ? "over" : undefined }, st ? { label: "الإنجاز", value: `${st.progress}٪` } : { label: FOCUS_TILES[2], value: e.participantCount }],
  };
}

/** المشهد أعلى القسم: مشهد نوع الحدث أو مبنى المشروع للعنصر المختار */
function EventScene({ e, face, details, today, onOpen, onStep }: { e: EventSummary; face: SceneFace; details: Details; today: string; onOpen: () => void; onStep?: (by: number) => void }) {
  const st = e.projectStats;
  const run = e.running;
  const { label, value, over, pct } = face;
  const amount = (v: number) => formatAmount(v, e.baseCurrency);
  const barPct = st?.restricted ? st.progress : run ? pct : focusFigure(e).pct;
  // الودجت في أندرويد يعرض آخر حدث شفته هنا
  const caption = run && !st?.restricted ? tr("دخل {a} · مصاريف {b}", { a: amount(run.income), b: amount(run.expenses) }) : st?.restricted || !e.plannedTotal ? tr(EVENT_TYPE_LABELS[e.type]) : tr("صرفتوا {a} من {b}", { a: amount(e.actualTotal), b: amount(e.plannedTotal) });
  useEffect(() => {
    pushWidget({ eventId: e.id, title: e.name, label: tr(label), amount: value, caption, pct: barPct, over, rtl: getLang() !== "en", quick: tr("قطة سريعة"), scan: tr("امسح رمز"), empty: tr("افتح حسبة لعرض ميزانيتك") });
  }, [e.id, e.name, label, value, caption, barPct, over]);
  const { bundle } = details;
  const mine = bundle?.event.id === e.id ? bundle : null;
  const project = e.type === "project";
  const stages = mine && project && !run ? stagesOf(mine) : [];
  return (
    <Scene
      of={e.id} name={e.name} icon={<Glyph e={EVENT_TYPE_ICONS[e.type]} size={17} />}
      note={project ? null : e.type === "monthly" ? "آخر شهر" : (dateRange(e.startDate, e.endDate, today) ?? EVENT_TYPE_LABELS[e.type])}
      label={label} value={value} over={over}
      vista={<Vista kind={vistaOf(e.type, !!run)} land={(mine ? tripPlace(tripCities(mine), mine.event.name, tripHotels(mine)) : tripPlace([], e.name)).land} people={mine ? residents(mine) : Array.from({ length: e.participantCount }, () => ({ name: "", clear: true }))} progress={st?.progress ?? 0} left={run ? shopLights(run.income, run.expenses) : over ? 0 : 1 - pct / 100} />}
      foot={!project && e.plannedTotal > 0 && <p className="mt-0.5 text-xs text-white/75">{caption}</p>}
      onOpen={onOpen} onPrev={onStep && (() => onStep(-1))} onNext={onStep && (() => onStep(1))}
      progress={project && !run ? st?.progress : undefined} stages={stages}
    />
  );
}

/** سطر القائمة: الاسم والموعد والباقي بنظرة، وما يحتاج انتباهك مكتوب تحته */
function rowFace(e: EventSummary, today: string, flags: Alert[] = []): RowFace {
  const st = e.projectStats;
  const run = e.running;
  const f = run ? runningFigure(run) : focusFigure(e);
  const over = f.kind === "over" && !st?.restricted;
  const done = isFinished(e, today);
  const when = whenLabel(e, today);
  const range = dateRange(e.startDate, e.endDate, today);
  const moves = e.moves ?? 0;
  const chips = [
    over && !run && <span key="over" className={cx(FLAG, "bg-over-50 text-over-600")}>فوق الميزانية</span>,
    ...flags.filter((a) => a.kind !== "over").map((a) => (
      <span key={a.kind} className={cx(FLAG, a.kind === "due" ? "bg-saffron-100 text-saffron-800" : "bg-over-50 text-over-600")}><span>{a.text}</span> <bdi className="num">{formatMoney(a.amount, a.currency)}</bdi></span>
    )),
    moves > 0 && !e.archivedAt && <span key="moves" className={cx(FLAG, "bg-save-50 text-save-600")}>{moves === 1 ? "باقي تحويل واحد" : moves === 2 ? "باقي تحويلان" : `باقي ${moves} تحويلات`}</span>,
    !moves && !!e.unsettled && !e.archivedAt && <span key="check" className={cx(FLAG, "bg-over-50 text-over-600")}>راجع بنود القطة</span>,
    done && e.type !== "project" && e.type !== "monthly" && !moves && e.actualTotal > 0 && <span key="done" className={cx(FLAG, "bg-save-50 text-save-600")}>تسوّت</span>,
    !!st?.late && <span key="late" className={cx(FLAG, "bg-over-50 text-over-600")}><span>مهام متأخرة</span> <span className="num">{st.late}</span></span>,
    !!st?.review && <span key="review" className={cx(FLAG, "bg-saffron-100 text-saffron-800")}><span>بانتظار الاعتماد</span> <span className="num">{st.review}</span></span>,
    !e.isOwner && <Badge key="guest" tone="saffron">مُضاف إليه</Badge>,
  ].filter(Boolean);
  return {
    note: st
      ? (run ? <span>قائم وله دخل</span> : <span>الإنجاز <span className="num">{st.progress}٪</span></span>)
      : <><span className="truncate">{e.type === "monthly" ? "كل شهر" : (range ?? EVENT_TYPE_LABELS[e.type])}</span>{(when === "الآن" || (!range && when)) && <><span aria-hidden>·</span><span>{when}</span></>}<span aria-hidden>·</span><span role="img" aria-label={`عدد المشاركين ${e.participantCount}`} className="num inline-flex shrink-0 items-center gap-1"><Icon name="users" size={13} />{e.participantCount}</span></>,
    value: st?.restricted ? `${st.progress}٪` : formatMoney(f.amount, e.baseCurrency),
    label: st?.restricted ? "إنجاز مهامي" : run ? (over ? "خسارة هذا الشهر" : "صافي هذا الشهر") : over ? "تجاوز" : f.kind === "left" ? "متبقي" : "المصروف",
    over,
    left: f.kind === "spent" ? 50 : 100 - f.pct,
    progress: st ? (run ? 100 : st.progress) : undefined,
    chips: chips.length ? chips : undefined,
    done,
  };
}

const FLAG = "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold";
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
function NewEventForm({ onSubmit, kind, startRunning = false }: { kind: NewKind; startRunning?: boolean; onSubmit: (input: NewEventInput) => Promise<void> }) {
  const project = kind === "project";
  const [name, setName] = useState("");
  const [running, setRunning] = useState(startRunning);
  const [busy, setBusy] = useState(false);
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

  const create = async () => {
    if (busy || !name.trim() || badPhone || badDates) return;
    const participants = people
      .filter((p) => p.name.trim() || p.phone.trim())
      .map((p) => {
        const ph = phoneOf(p.phone);
        return { name: p.name.trim() || formatPhoneDisplay(ph), phoneNormalized: ph };
      });
    const base = { name, type, ...(participants.length ? { participants } : {}), ...(!project && !monthly ? { baseCurrency: currency, startDate: from || null, endDate: to || from || null } : { baseCurrency: homeCurrency() }) };
    const submit = async (input: NewEventInput) => {
      setBusy(true);
      await onSubmit(input).finally(() => setBusy(false));
    };
    if (monthly) return submit(base);
    if (project && running) return submit({ ...base, running: true });
    const amounts=mode==="total"?[total]:rows.map(row=>row.amount);
    if(amounts.some(raw=>raw.trim()&&parseAmountInput(raw)==null))return void tell("راجع المبالغ. اكتب الآلاف دون فواصل والكسور بنقطة.");
    if (mode === "total") {
      const t = amountOf(total);
      return submit({ ...base, ...(t > 0 ? { budgetMode: "top_down" as const, totalBudget: t } : {}) });
    }
    const items = rows.filter((r) => r.title.trim() || amountOf(r.amount) > 0).map((r) => ({ title: r.title, plannedAmount: amountOf(r.amount) }));
    return submit({ ...base, items });
  };
  const setRow = (id: number, patch: Partial<{ title: string; amount: string }>) => setRows((xs) => xs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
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
        <Button type="submit" size="lg" className="h-14 w-full text-lg" disabled={busy || !name.trim() || badPhone}>
          {busy ? "لحظة…" : "إنشاء"} <PointsCost kind={creationKind(type)} />
        </Button>
        <PointsLeft />
      </div>
    </form>
  );
}

/** زر رجوع الجوال: من صفحة داخلية إلى «حسابي»، ومنه إلى القسم السابق */
function AccountBack({ onBack }: { onBack: () => void }) {
  useBackStep(onBack);
  return null;
}

type AccountView = "menu" | "email" | "theme" | "password" | "name" | "feedback" | "replies" | "sms" | "delete" | "alerts" | "insights" | "bio" | "points" | "shortcuts";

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
        <SmsCode otp={otp} purpose="link" initialPhone={phone} onLinked={() => { setLinked(phone); void claimGift(); }} />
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
const ACCOUNT_TITLES: Record<AccountView, string> = { menu: "حسابي", theme: "المظهر", password: "تغيير الرمز السري", name: "تعديل الاسم", feedback: "اقترح علينا", replies: "ملاحظاتك والردود عليها", sms: "الدخول برسالة SMS", email: "بريد الاستعادة", delete: "حذف الحساب", alerts: "التنبيهات", insights: "التحليل الذكي", bio: "القفل بالبصمة", points: "نقاطي", shortcuts: "اختصارات زر +" };

function AccountMenu({ isAdmin, canFeedback, canSms, recovery, onPick, onSignOut, onExport, onDeleteAccount }: { isAdmin: boolean; canFeedback: boolean; canSms: boolean; recovery?: EmailRecovery; onPick: (v: AccountView) => void; onSignOut: () => void; onExport?: () => Promise<void>; onDeleteAccount?: () => Promise<void> }) {
  const row = "press flex w-full items-center gap-3 px-4 py-3.5 text-start text-sm font-semibold hover:bg-surface/60";
  const [exporting, setExporting] = useState(false);
  const points = usePoints();
  useEffect(() => void loadPoints().catch(() => undefined), []);
  return (
    <div className="space-y-4">
      {points && (
        <button type="button" onClick={() => onPick("points")} className="press flex w-full items-center gap-3 rounded-[20px] border border-teal-600/30 bg-teal-50 px-4 py-3.5 text-start">
          <IconChip name="coins" size={18} className="sm" />
          <span className="min-w-0 flex-1">
            <b className="block text-sm text-teal-900">نقاطي</b>
            <span className="block text-xs text-ink-700">الأسعار وسجل الاستخدام</span>
          </span>
          <b className="num text-xl text-teal-900">{points.balance.toLocaleString("en-US")}</b>
          <Icon name="forward" size={16} className="text-teal-800" />
        </button>
      )}
      <Card className="divide-y divide-sand-100 overflow-hidden">
        <button className={row} onClick={() => onPick("name")}>
          <IconChip name="pen" size={18} className="sm" />
          <span className="flex-1">تعديل الاسم</span>
        </button>
        <button className={row} onClick={() => onPick("theme")}>
          <IconChip name="palette" size={18} className="sm" />
          <span className="flex-1">المظهر</span>
        </button>
        <CompanionSetting />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-sm font-semibold">
          <IconChip name="globe" size={18} className="sm" />
          <span className="grow whitespace-nowrap">اللغة</span>
          <LangSwitch className="ms-auto shrink-0" />
        </div>
        <button className={row} onClick={() => onPick("shortcuts")}>
          <IconChip name="plus" size={18} className="sm" />
          <span className="flex-1">اختصارات زر +</span>
        </button>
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

/** الاسم الأول للتحية في النظرة العامة */
const firstName = (name: string) => {
  const f = name.trim().split(/\s+/)[0] ?? "";
  return f.length > 18 ? f.slice(0, 17) + "…" : f;
};
/** تاريخ اليوم للرأس: اليوم والشهر بالميلادي وبأرقام لاتينية مثل بقية التطبيق */
const todayLabel = () =>
  new Intl.DateTimeFormat(getLang() === "en" ? "en-GB" : "ar-u-nu-latn-ca-gregory", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
/** عدد أيام الشهر الحالي، لقمر مشهد البيت */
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
            <li>اضغط «فئات الإشعارات» (Notification categories)، وشغّل «المواقع» (Sites) وتحتها <bdi dir="ltr" translate="no">{window.location.host}</bdi></li>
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
      <p className="text-xs leading-relaxed text-ink-500">يظهر كل تنبيه في سطر الحدث أو المشروع نفسه، وضمان الفواتير في قسم الفواتير والجرس. الإعداد محفوظ على هذا الجهاز.</p>
    </div>
  );
}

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

/** ضمانات عقود المشاريع القريبة، في قسم المشاريع فقط. ضمانات الفواتير مكانها قسم الفواتير والجرس */
function ContractCard({ owner, projects, onOpen }: { owner: string; projects: EventSummary[]; onOpen: (id: string) => void }) {
  const prefs = useAlertPrefs();
  const rows = useContractWarranties(owner, projects).map((c) => ({ key: c.id, days: c.days, until: c.until, name: c.title, by: [c.contractor, projects.find((p) => p.id === c.eventId)?.name].filter(Boolean).join(" · "), open: () => { onOpen(c.eventId); window.scrollTo(0, 0); } }));
  return prefs.warranty ? <WarrantyList rows={rows} /> : null;
}

const SHORTCUT_LABELS: Record<ShortcutKey, string> = { spend: "إضافة مصروف", bill: "تصوير فاتورة", event: "رحلة أو مناسبة", project: "مشروع جديد", house: "إضافة لمصروف البيت", bills: "فواتيري", split: "قطة سريعة", scan: "امسح رمز QR" };

/** من حسابي: أي أربعة اختصارات تطلع حول زر +، ونطاق «إضافة مصروف» */
function ShortcutSettings() {
  const [list, setList] = useState<ShortcutKey[]>(DEFAULT_SHORTCUTS);
  const [scope, setScope] = useState<AddScope>("all");
  useEffect(() => { setList(loadShortcuts()); setScope(loadAddScope()); }, []);
  const toggle = (k: ShortcutKey) => {
    const next = list.includes(k) ? list.filter((x) => x !== k) : list.length < 4 ? [...list, k] : list;
    setList(next);
    if (next.length === 4) saveShortcuts(next);
  };
  return (
    <div className="space-y-3">
      <Card className="space-y-2 p-4">
        <p className="font-semibold text-ink-900">اختر 4 اختصارات · {list.length} من 4</p>
        <p className="text-xs text-ink-500">الأول يطلع أكبر واحد. الترتيب حسب اختيارك.</p>
        <div className="grid grid-cols-2 gap-2">
          {SHORTCUT_KEYS.map((k) => {
            const at = list.indexOf(k);
            return (
              <button key={k} type="button" aria-pressed={at >= 0} onClick={() => toggle(k)} disabled={at < 0 && list.length >= 4}
                className={cx("press flex min-h-11 items-center gap-2 rounded-xl border px-3 text-start text-sm font-semibold disabled:opacity-40", at >= 0 ? "border-teal-600 bg-teal-50 text-teal-900" : "border-sand-300")}>
                {at >= 0 && <b className="num grid size-5 place-items-center rounded-full bg-teal-700 text-2xs text-white">{at + 1}</b>}
                {SHORTCUT_LABELS[k]}
              </button>
            );
          })}
        </div>
        {list.length < 4 && <p role="status" className="text-xs text-over-600">اختر {4 - list.length} كمان عشان ينحفظ.</p>}
      </Card>
      <Card className="space-y-2 p-4">
        <p className="font-semibold text-ink-900">«إضافة مصروف» في الأحداث والمشاريع</p>
        <Segmented value={scope} onChange={(v) => { setScope(v); saveAddScope(v); }} options={[{ value: "all", label: "كل الوجهات" }, { value: "page", label: "الصفحة الحالية بس" }]} />
        <p className="text-xs text-ink-500">{scope === "all" ? "تطلع وجهات الصفحة أول، وبعدها الباقي ومصروف البيت." : "تطلع وجهات الصفحة اللي أنت فيها بس."} النظرة العامة تطلع كل شي دائمًا.</p>
      </Card>
    </div>
  );
}
