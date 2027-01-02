"use client";
import { RecapButton } from "../native/RecapStory";
import { photoStore } from "@/lib/photoStore";
import { ask } from "@/lib/dialog";
import {receiptLimit,receiptMarker,sameReceipt} from "@/lib/receiptReview";

import { useMemo, useEffect, useRef, useState } from "react";
import { useOutOfView } from "@/lib/useOutOfView";
import type { TalkFocus } from "@/lib/talkCore";
import { TripBookings } from "../trip/TripBookings";
import type { CategoryKey, EventBundle, ExpenseItem, Profile } from "@/types/budget";
import { CATEGORY_LABELS, EVENT_TYPE_ICONS, EVENT_TYPE_LABELS } from "@/types/budget";
import { createItem } from "@/lib/factory";
import {EventSummaryPanel} from "./EventSummaryPanel";
import { formatMoney } from "@/lib/format";
import { t as tr } from "@/lib/i18n";
import { buddyReact } from "@/lib/companion";
import { computeTotals, spendable, plannerRoom, releaseSavings } from "@/lib/accounting";
import { dateRange } from "@/lib/dateRange";
import { activeParticipants, closeMonth, formatMonth, isMonthly, latestMonthKey, mergeMonthView, monthView, monthsOf, reopenMonth, startNextMonth } from "@/lib/monthly";
import type { StorageAdapter } from "@/lib/storage";
import { siteUrl } from "@/lib/supabase";
import { BudgetLedger } from "../budget/BudgetLedger";
import { CategoryAllocation } from "../budget/CategoryAllocation";
import { ItemForm, type ItemDraft } from "../budget/ItemForm";
import { UpcomingPayments } from "../budget/UpcomingPayments";
import { VarianceBar } from "../budget/VarianceBar";
import { HeadVista } from "../visual/HeadVista";
import { ParticipantsManager } from "../participants/ParticipantsManager";
import { MonthBar, MonthStatus, StartMonthForm, monthSettled } from "../monthly/MonthTools";
import { MyBalanceCard } from "../qatta/MyBalanceCard";
import { SettlementView } from "../qatta/SettlementView";
import { AmountInput, Button, Card, Field, Segmented, Sheet, cx } from "../ui";
import { AddChooser } from "./AddChooser";
import { computeTransfers,invalidSettlementItems } from "@/lib/accounting";
import { ProjectTools } from "./ProjectTools";
import { ProjectBoard } from "../projects/ProjectBoard";
import { BudgetBreakdown } from "../budget/BudgetBreakdown";
import { PlannerTabs } from "../planner/PlannerTabs";
import { SuggestedItems } from "../planner/SuggestedItems";
import { cancelSuggested } from "@/lib/suggested";
import { ChatThread, EventSettings, EventTalk, ReceiptImport, SharePanel, SmartImport, SmartPlanner, TravelAssistant, prefetchEventTools } from "./lazyTools";
import { buildView, hasBuild, INCOME_KEY, mergeBuildView, netTotals, startIncome, tracksIncome } from "@/lib/income";
import { RunningBoard } from "../projects/RunningBoard";
import { IncomeForm } from "../projects/IncomeForm";
import { ProjectInvoices } from "../projects/ProjectInvoices";
import { SubTabs } from "../Scene";
import { myRole, seesAll, canLead, today } from "@/lib/project";
import { Glyph, Icon, type IconName } from "../Icon";
import { NavBar } from "../NavBar";
import { guessCategory } from "@/lib/categoryGuess";
import { parseBankSms, smsNote } from "@/lib/bankSms";
import { amountDraft, takeQuickAdd } from "@/lib/quickAdd";

type Tab = "work" | "budget" | "talk" | "people" | "qatta" | "import" | "planner" | "share" | "settings";

const TABS: { key: Tab; label: string; icon: IconName }[] = [
  { key: "work", label: "المشروع", icon: "steps" },
  { key: "budget", label: "الميزانية", icon: "receipt" },
  { key: "talk", label: "المحادثة", icon: "chat" },
  { key: "people", label: "المشاركون", icon: "users" },
  { key: "qatta", label: "القطة", icon: "swap" },
  { key: "planner", label: "المساعد", icon: "compass" },
  { key: "share", label: "مشاركة", icon: "link" },
  { key: "settings", label: "الإعدادات", icon: "gear" },
];

import type {Bill} from "@/lib/bills";
export function EventWorkspace({ taskFocus,startAtInvoices,onTaskSaved, openBills,incoming,clearIncoming,
  bundle: full,
  focus,
  profile,
  storage,
  syncState,
  onChange: onFullChange,
  onBack,
  onDelete,
  notify,
}: {
  taskFocus?:string;
  /** يفتح المشروع على قسم فواتيره مباشرة */
  startAtInvoices?:boolean;
  onTaskSaved:(task:import("@/types/project").ProjectTask,deleted:boolean)=>void;
  incoming?:Bill;clearIncoming:()=>void;openBills:(files?:File[],seed?:Partial<Bill>,long?:boolean)=>void;
  bundle: EventBundle;
  focus?: (TalkFocus & { n: number }) | null;
  profile: Profile;
  storage: StorageAdapter;
  syncState: "idle" | "saving" | "saved" | "error" | "offline";
  onChange: (b: EventBundle) => void;
  onBack: () => void;
  onDelete: () => void;
  notify: (msg: string) => void;
}) {
  const [budgetSettings, setBudgetSettings] = useState(false);
  const [initialTask,setInitialTask]=useState(taskFocus);
  useEffect(()=>{setInitialTask(undefined)},[]);
  const [tab, setTab] = useState<Tab>(incoming?"import":full.event.type === "project" ? "work" : "budget");
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, [tab, full.event.id]);
  // «import» لم يعد تبويبًا: هو شاشة مراجعة الفاتورة القادمة فقط، تفتح معها وتُغلق بعدها
  useEffect(() => {
    if (incoming) setTab("import");
    else setTab((t) => (t === "import" ? (full.event.type === "project" ? "work" : "budget") : t));
  }, [incoming, full.event.type]);
  const [editing, setEditing] = useState<{ draft: ItemDraft; isNew: boolean } | null>(null);
  const [startingMonth, setStartingMonth] = useState(false);
  const [commenting, setCommenting] = useState<ExpenseItem | null>(null);
  const [talkFocus, setTalkFocus] = useState<(TalkFocus & { n: number }) | null>(null);
  const [remindNow, setRemindNow] = useState(0);
  const [commentAt, setCommentAt] = useState<string | undefined>();

  // جاي من إشعار: نفتح المحادثة أو الاقتراحات أو تعليقات البند مباشرة
  useEffect(() => {
    if (!focus) return;
    const item = focus.view === "comments" ? full.items.find((i) => i.id === focus.itemId) : undefined;
    if (item) {
      setCommentAt(focus.at);
      setCommenting(item);
      return;
    }
    if (focus.view === "people") return setTab("people");
    if (focus.view === "remind") {
      setRemindNow(focus.n);
      return setTab("qatta");
    }
    setTab("talk");
    setTalkFocus(focus.view === "comments" ? { view: "chat", n: focus.n } : focus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);
  const { event } = full;
  const project = event.type === "project";
  const monthly = isMonthly(full);
  // المقاول والعامل يرون مهامهم فقط، والمشاهد لا يرى أدوات التعديل
  const role = project ? myRole(full, profile) : null;
  const projectReadOnly=!!role&&!canLead(role);
  // أسماء الجهات المسجلة في «ملفات الجهات» تظهر ضمن اقتراحات حقل الجهة
  const [profiledVendors,setProfiledVendors]=useState<string[]>([]);
  useEffect(()=>{
    const on=(e:Event)=>{const d=(e as CustomEvent<{eventId:string;names:string[]}>).detail;if(d?.eventId===event.id)setProfiledVendors(d.names)};
    window.addEventListener("project-vendors",on);
    return ()=>window.removeEventListener("project-vendors",on);
  },[event.id]);
  const limited = !!role && !seesAll(role);
  const myRow = full.participants.find((p) => (p.profileId && p.profileId === profile.id) || (!!profile.phoneNormalized && p.phoneNormalized === profile.phoneNormalized));
  const viewOnlyAccess = event.ownerId !== profile.id && myRow?.access === "view";
  const tabs = TABS.filter(
    (entry) =>
      (entry.key !== "planner" || event.type === "trip") &&
      (entry.key !== "work" || project) &&
      (!limited || entry.key === "work" || entry.key === "talk") &&
      (!projectReadOnly || (entry.key !== "import" && entry.key !== "share" && entry.key !== "settings")) &&
      (!viewOnlyAccess || (entry.key !== "import" && entry.key !== "share" && entry.key !== "settings" && entry.key !== "planner")),
  );
  // الشريط السفلي لصفحات المحتوى كلها ظاهرة (بدون «المزيد»)، والأدوات العامة (المحادثة، المشاركة والإعدادات) أيقونات أعلى الصفحة
  const [moreOpen, setMoreOpen] = useState(false);
  // زر + يفتح طرق الإضافة كلها في مكان واحد (يدوي، تصوير، ملف، من فواتيري، لصق رسالة)
  const running = project && tracksIncome(full);
  // «الدخل والمصاريف» ظاهر دائمًا فوق المشروع لمن يديره، ولو ما بدأ الدخل بعد. والمشروع القائم من أوله لا تظهر له مراحل
  // صفحة الحدث (رحلة أو مناسبة) مقسومة تبويبات بدل صفحة طويلة
  const [evView, setEvView] = useState<"summary" | "items" | "plan" | "trip">("summary");
  const splitEvent = !project && !monthly;
  const show = (v: "summary" | "items" | "plan" | "trip") => !splitEvent || evView === v;
  const [workView, setWorkView] = useState<"money" | "phases" | "bills">(startAtInvoices && !limited ? "bills" : !running || taskFocus ? "phases" : "money");
  const build = project ? buildView(full) : full;
  const moneyTab = project && !limited && (running || (canLead(role!) && !viewOnlyAccess));
  const workTabs = moneyTab && (!running || workView === "phases" || hasBuild(full));
  // نموذج الدخل: سجل موجود أو جديد بتاريخ
  const [incomeForm, setIncomeForm] = useState<{ item?: ExpenseItem; date?: string; amount?: number | null; title?: string; from?: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [pasting, setPasting] = useState<string | null>(null);
  const HEADER_KEYS: Tab[] = ["talk", "share", "settings"];
  const headerTabs = tabs.filter((t) => HEADER_KEYS.includes(t.key));
  const navTabs = tabs.filter((t) => !HEADER_KEYS.includes(t.key) && t.key !== "import");
  const primaryTabs = navTabs.length <= 4 ? navTabs : navTabs.slice(0, 3);
  const moreTabs = navTabs.filter((t) => !primaryTabs.includes(t));
  const tabLabel = (t: (typeof tabs)[number]) => (project && t.key === "qatta" ? "التسوية" : running && t.key === "budget" ? "المصاريف" : t.label);

  // القطة الشهرية: كل شهر يُعرض وحده (بنوده وتسويته ورصيده المنقول) ثم تُدمج تعديلاته في الحدث كاملاً
  const [pickedMonth, setPickedMonth] = useState<string | null>(null);
  const months = monthly ? monthsOf(full) : [];
  const monthKey = monthly ? (months.some((m) => m.key === pickedMonth) ? pickedMonth! : latestMonthKey(full)) : undefined;
  const month = months.find((m) => m.key === monthKey);
  const locked = month?.status === "closed";
  const bundle = monthly && monthKey ? monthView(full, monthKey) : full;
  const onChange = (next: EventBundle) => onFullChange(monthly && monthKey ? mergeMonthView(full, next, monthKey) : next);
  const totals = computeTotals(bundle);
  const me = full.participants.find((p) => (p.profileId && p.profileId === profile.id) || (!!profile.phoneNormalized && p.phoneNormalized === profile.phoneNormalized));
  // المشارك اللي صلاحيته «مشاهدة» يشوف كل شي بلا أدوات تعديل
  const isOwner = event.ownerId === profile.id;
  const viewOnly = (!isOwner && me?.access === "view") || projectReadOnly;
  const ro = locked || viewOnly;
  const pendingTransfers = monthly ? computeTransfers(bundle).length : 0;
  const memberCount = monthly && monthKey ? activeParticipants(full, monthKey).filter((p) => !p.removedAt).length : full.participants.filter((p) => !p.removedAt).length;

  const upsertItem = (item: ExpenseItem) => {
    if (ro) return;
    const exists = bundle.items.some((i) => i.id === item.id);
    // البند الجديد يبان في تبويب المصروفات
    if (!exists && splitEvent) { setTab("budget"); setEvView("items"); }
    onChange({ ...bundle, items: exists ? bundle.items.map((i) => (i.id === item.id ? item : i)) : [...bundle.items, item] });
    // البند الذي حُفظ يلمع مكانه في القائمة حتى تعرف وين راح
    window.setTimeout(() => {
      const row = document.querySelector<HTMLElement>(`[data-item="${CSS.escape(item.id)}"]`);
      if (!row) return;
      const r = row.getBoundingClientRect();
      if (r.top < 80 || r.bottom > window.innerHeight - 110) row.scrollIntoView({ block: "center", behavior: "smooth" });
      row.classList.remove("row-saved");
      void row.offsetWidth;
      row.classList.add("row-saved");
    }, 280);
  };
  // بند خطة ضغط صاحبه «حجزته»: ننتقل للحجوزات ونفتح تأكيده
  const [booking, setBooking] = useState<ExpenseItem | null>(null);
  useEffect(() => { if (booking && splitEvent) setEvView("trip"); }, [booking, splitEvent]);
  const bookItem = (item: ExpenseItem) => { setBooking(item); setTab("budget"); };
  const cancelPlanned = (ids: string[]) => {
    const { bundle: next, removed } = cancelSuggested(bundle, ids);
    if (!removed) return;
    onChange(next);
    notify(removed === 1 ? "أُلغي البند المقترح" : `أُلغي ${removed} بنود مقترحة`);
  };
  const deleteItem = (id: string) => onChange({ ...bundle, items: bundle.items.filter((i) => i.id !== id) });
  // من سطر البند مباشرة: بعد التأكيد نحذف من آخر نسخة، فقد يصل تعديل من غيري والسؤال مفتوح
  const latestBundle = useRef({ bundle, onChange });
  latestBundle.current = { bundle, onChange };
  const askDeleteItem = async (item: ExpenseItem) => {
    if (!(await ask(`حذف «${item.title}»؟ يطلع مبلغه من الحساب، ولا يمكن إرجاعه.`))) return;
    const now = latestBundle.current;
    now.onChange({ ...now.bundle, items: now.bundle.items.filter((i) => i.id !== item.id) });
    notify("حُذف البند");
  };
  const openNew = (categoryKey?: CategoryKey, draft: ItemDraft = {}) =>
    setEditing({ draft: { ...draft, categoryKey: categoryKey ?? bundle.categories[0]?.key ?? "supplies", autoCategory: categoryKey == null && draft.categoryKey == null }, isNew: true });

  const addManual = (amount: number | null, title = "") => openNew((title && guessCategory(title, bundle.categories)) || undefined, { ...amountDraft(event, amount, today(), running), ...(title ? { title } : {}), ...(running ? { dueDate: today() } : {}) });
  // ورقة الإضافة الموحدة: المبلغ مكتوب = يُحفظ مدفوعًا من جيبك مباشرة بدون صفحة ثانية، وتعديله بالضغط على البند
  const quickSpend = (amount: number | null, title = "") => {
    if (!amount || amount <= 0 || !me || ro) return addManual(amount, title);
    const categoryKey = (title && guessCategory(title, bundle.categories)) || bundle.categories[0]?.key || "supplies";
    upsertItem(createItem(event, {
      title: title || "مصروف", categoryKey, status: "paid", plannedAmount: amount, actualAmount: amount, paidByParticipantId: me.id,
      ...(monthKey ? { monthKey } : {}), ...(running ? { dueDate: today() } : {}),
    }));
    notify("أُضيف المصروف. اضغط عليه لو تبي تعدّل");
  };
  // الدخل في أي مشروع: لو ما كان يسجّل الدخل يبدأ الحين، وكل ما قبله يبقى كلفة بناء
  const quickIncome = (amount: number | null, title?: string, from?: string) => {
    if (!project || ro) return;
    const b = running ? full : startIncome(full);
    if (!amount || amount <= 0) {
      if (!running) onFullChange(b);
      return setIncomeForm({ date: today(), amount, title, from });
    }
    // المبلغ مكتوب: ينحفظ دخل مستلم باسمك مباشرة، مثل مصروف البيت، وتعديله بالضغط عليه
    const item = {
      ...createItem(event, { title: title || "دخل", categoryKey: INCOME_KEY }),
      status: "paid" as const, plannedAmount: amount, actualAmount: amount, paidByParticipantId: me?.id ?? null, dueDate: today(), vendor: from || null, recurring: false,
    };
    onFullChange({ ...b, income: [...(b.income ?? []), item] });
    notify("أُضيف الدخل. اضغط عليه لو تبي تعدّل");
  };
  // رسالة بنك واردة في مشروع: تنفتح كدخل مباشرة
  const onPasted = (text: string) => {
    const sms = parseBankSms(text);
    const sameCur = !sms.currency || sms.currency === event.baseCurrency;
    if (project && sms.direction === "in" && sms.amount && sameCur) return quickIncome(sms.amount, sms.label ?? undefined, sms.party ?? undefined);
    // رسالة شراء واضحة: تنحفظ مصروف باسم التاجر مباشرة
    if (sms.direction === "out" && sms.amount && sameCur && smsNote(sms)) return quickSpend(sms.amount, smsNote(sms));
    setPasting(text);
  };
  // إضافة بدأت من زر + في الصفحة الرئيسية: نكملها هنا مرة واحدة
  useEffect(() => {
    const q = takeQuickAdd(event.id);
    if (!q) return;
    if (ro) return notify(locked ? "هذا الشهر مقفل، فما نقدر نضيف فيه" : "صلاحيتك هنا مشاهدة فقط");
    if (q.kind === "manual") quickSpend(q.amount, q.title);
    else if (q.kind === "income") quickIncome(q.amount, q.title);
    else if (q.kind === "paste") onPasted(q.text);
    else openBills(q.files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id]);

  // صورة إثبات التحويل: في السحابة تُرفع لحاوية الحدث الخاصة (يقرؤها أعضاؤه فقط)، ومحليًا تُحفظ صغيرة على الجهاز
  const proofs = useMemo(() => photoStore(storage.mode, full.event.id), [storage.mode, full.event.id]);

  // زر الرجوع يبقى ظاهرًا بعد النزول في الصفحة: الآيفون ما فيه زر رجوع بالجهاز
  const head = useRef<HTMLElement>(null);
  const headAway = useOutOfView(head);
  // الحفظ تلقائي بلا زر: «تم الحفظ» تظهر ثانيتين بعد كل حفظ حتى يعرف إن تعديله انحفظ
  const [savedFlash, setSavedFlash] = useState(false);
  useEffect(() => {
    if (syncState !== "saved") return;
    setSavedFlash(true);
    const t = setTimeout(() => setSavedFlash(false), 2500);
    return () => clearTimeout(t);
  }, [syncState]);

  return (
    <div className="screen-in in-scene min-h-dvh">
      <HeadVista bundle={bundle} totals={totals} />
      <header ref={head} className="safe-top event-head px-5 pt-7">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 pb-2">
          <button onClick={onBack} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/8 hover:bg-white/15" aria-label="رجوع">
            <Icon name="back" size={18} />
          </button>
          <div className="min-w-24 flex-1">
            <h1 className="head-title truncate text-2xl">{event.name}</h1>
            <p className="head-muted truncate text-xs">
              <Glyph e={EVENT_TYPE_ICONS[event.type]} size={14} /> {EVENT_TYPE_LABELS[event.type]}
              {monthly && monthKey && `، ${formatMonth(monthKey)}`}
              {/* الموعد مختصرًا في سطر واحد: «15 – 18 يناير · 3» */}
              {!monthly && dateRange(event.startDate, event.endDate, today()) && <><span aria-hidden> · </span>{dateRange(event.startDate, event.endDate, today())}</>}
              <span aria-hidden> · </span><span role="img" aria-label={`عدد المشاركين ${memberCount}`} className="num inline-flex items-center gap-0.5 align-middle"><Icon name="users" size={12} />{memberCount}</span>
            </p>
            {/* حالة الحفظ في سطرها حتى ما يلتف سطر الموعد */}
            {(syncState === "saving" || syncState === "error" || (syncState === "saved" && savedFlash)) && (
              <p role="status" className={cx("text-xs font-semibold", syncState === "error" ? "text-[#ff9b85]" : syncState === "saved" ? "text-[#34d399]" : "head-muted")}>
                {syncState === "saving" ? "جارٍ الحفظ…" : syncState === "error" ? "لم يُحفظ" : "تم الحفظ ✓"}
              </p>
            )}
            {syncState === "offline" && <p role="status" className="text-xs font-semibold text-[#ffd27a]">محفوظ على جهازك، يُرسل عند عودة الاتصال</p>}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {headerTabs.map((t) => (
              <button key={t.key} onClick={() => setTab(t.key)} aria-label={tabLabel(t)} title={tabLabel(t)} aria-current={tab === t.key ? "page" : undefined}
                className={cx("press grid h-11 w-11 place-items-center rounded-full transition-colors", tab === t.key ? "bg-white text-teal-900" : "bg-white/8 hover:bg-white/15")}>
                <Icon name={t.icon} size={19} />
              </button>
            ))}
            {!limited && !viewOnly && (
              <button onClick={() => setBudgetSettings(true)} aria-label="تعديل الميزانية" title="تعديل الميزانية" className="press grid h-11 w-11 place-items-center rounded-full bg-white/8 hover:bg-white/15">
                <Icon name="pen" size={18} />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* الشريط ثابت أعلى الشاشة في الجوال والكمبيوتر */}
      {!limited && (
        <VarianceBar onBack={onBack} away={headAway} running={running && !(tab === "work" && workView === "phases") ? netTotals(bundle) : undefined} totals={running ? computeTotals(build) : totals} currency={event.baseCurrency} contingencyPercent={event.contingencyPercent} building={event.type === "project" && !running && !event.archivedAt} spend={!running && !project && !monthly ? spendable(bundle) : undefined} onReleaseSavings={ro ? undefined : () => { const r = releaseSavings(bundle.items); if (r.changed) { onChange({ ...bundle, items: r.items }); buddyReact("savings", tr("وفّرتوا، والوفر رجع للمتاح")); notify(`رجع الوفر للمتاح من ${r.changed} ${r.changed === 1 ? "بند" : "بنود"}`); } }} />
      )}

      {limited && headAway && (
        <button onClick={onBack} aria-label="رجوع" className="press fixed start-3 z-30 grid size-11 place-items-center rounded-full bg-teal-900 text-white shadow-lg" style={{ top: "calc(env(safe-area-inset-top) + 0.75rem)" }}>
          <Icon name="back" size={18} />
        </button>
      )}

      <main key={tab} className="pb-nav settle mx-auto max-w-5xl space-y-4 px-4 pt-4">
        {tab === "budget" && splitEvent && (
          <SubTabs label="أقسام الحدث" value={evView} onChange={setEvView} tabs={[
            { key: "summary", label: "الملخص" },
            { key: "items", label: "المصروفات" },
            { key: "plan", label: "التخطيط" },
            ...(event.type === "trip" ? [{ key: "trip" as const, label: "الرحلة" }] : []),
          ]} />
        )}
        {!limited && (tab === "budget" || tab === "planner") && (!running || hasBuild(full)) && (!splitEvent || tab !== "budget" || evView === "plan") && <BudgetBreakdown bundle={build === full ? bundle : build} />}
        {viewOnlyAccess && tab !== "talk" && (
          <p className="rounded-xl bg-sand-100 px-3 py-2 text-xs text-ink-700"><Icon name="eye" size={14} /> صلاحيتك هنا مشاهدة فقط. تقدر تتكلم في المحادثة وترسل اقتراح لصاحب الحدث.</p>
        )}
        {monthly && monthKey && month && (tab === "budget" || tab === "people" || tab === "qatta") && (
          <div className="space-y-3">
            <MonthBar bundle={full} selected={monthKey} onSelect={setPickedMonth} onStartNext={viewOnly ? undefined : () => setStartingMonth(true)} />
            <MonthStatus
              month={month}
              settled={monthSettled(full, monthKey)}
              pending={pendingTransfers}
              onClose={viewOnly ? undefined : async () => {
                if(invalidSettlementItems(bundle).length)return notify("راجع البنود المعلّقة في التسوية قبل إقفال الشهر");
                if (pendingTransfers && !(await ask(`باقي ${pendingTransfers} تحويل في ${formatMonth(monthKey)}. يُقفل الشهر وينتقل الباقي للشهر التالي كرصيد سابق. متابعة؟`))) return;
                onFullChange(closeMonth(full, monthKey, profile.displayName));
                notify(`أُقفل ${formatMonth(monthKey)}`);
              }}
              onReopen={viewOnly ? undefined : async () => {
                if (!(await ask(`إعادة فتح ${formatMonth(monthKey)}؟ سيُسجّل أنك فتحته الآن.`))) return;
                onFullChange(reopenMonth(full, monthKey, profile.displayName));
                notify(`أُعيد فتح ${formatMonth(monthKey)}`);
              }}
            />
          </div>
        )}
        {tab === "work" && project && !limited && (
          <SubTabs label="أقسام المشروع" value={workView} onChange={setWorkView} tabs={[
            ...(workTabs ? [{ key: "phases" as const, label: "البناء والتنفيذ" }, { key: "money" as const, label: "الدخل والمصاريف" }] : [running ? { key: "money" as const, label: "الدخل والمصاريف" } : { key: "phases" as const, label: "البناء والتنفيذ" }]),
            { key: "bills", label: "الفواتير" },
          ]} />
        )}
        {tab === "work" && project && !limited && workView === "bills" && (
          <ProjectInvoices bundle={full} owner={profile.id} cloud={storage.mode === "cloud" && !storage.demo} lead={!ro} onAdd={(files) => openBills(files)} onMine={() => openBills()} onItem={(item) => setEditing({ draft: item, isNew: false })} notify={notify} />
        )}
        {tab === "work" && running && !limited && workView === "money" && (
          <RunningBoard bundle={full} readOnly={ro} meId={me?.id} onChange={onFullChange} notify={notify}
            onEntry={(kind, at) => {
              if (kind === "income") return setIncomeForm(at);
              if ("item" in at) setEditing({ draft: at.item, isNew: false });
              else openNew(undefined, { dueDate: at.date });
            }} />
        )}
        {tab === "work" && !running && moneyTab && workView === "money" && (
          <Card className="space-y-4 p-5">
            <div>
              <h2 className="title-md">بدأ المشروع يدخل لك فلوس؟</h2>
              <p className="mt-1 text-sm text-ink-700">سجّل دخله ومصاريف تشغيله، ونطلع لك صافي كل شهر وكم رجع لك من كلفة البناء.</p>
            </div>
            <ul className="space-y-2 text-sm">
              {["اللي صرفته حتى الآن يُحسب كلفة بناء", "المراحل والمهام تبقى مكانها وتكمل عليها", "تقدر توقفه من الإعدادات ما دام ما سجلت دخل"].map((x) => (
                <li key={x} className="flex items-start gap-2"><Icon name="check" size={16} className="mt-0.5 shrink-0 text-save-600" /><span>{x}</span></li>
              ))}
            </ul>
            <Button className="w-full" onClick={() => { onFullChange(startIncome(full)); notify("تقدر الآن تسجل دخل المشروع ومصاريفه"); }}>ابدأ تسجيل الدخل</Button>
          </Card>
        )}
        {tab === "work" && project && (limited || workView === "phases" || (!moneyTab && workView !== "bills")) && <ProjectBoard paymentAction={ro?undefined:(item,vendor)=>item?setEditing({draft:item,isNew:false}):openNew(undefined,{vendor:vendor??null,status:"planned"})} taskFocus={initialTask} onTaskSaved={onTaskSaved} bundle={limited ? full : build} profile={profile} storage={storage} onChange={(next) => onFullChange(limited ? next : mergeBuildView(full, next))} notify={notify} />}
        {tab === "budget" && (
          <>
            {show("summary") && !project&&!monthly&&<RecapButton bundle={bundle}/>}
            {show("summary") && !project&&!monthly&&<EventSummaryPanel bundle={bundle}/>}
            {show("trip") && event.type === "trip" && <TripBookings bundle={bundle} readOnly={ro} mode={storage.mode} onChange={onChange} confirm={booking} onConfirmOpened={() => setBooking(null)} expanded={splitEvent} />}
            {show("summary") && <MyBalanceCard bundle={bundle} meId={me?.id} onOpenSettlement={() => setTab("qatta")} />}
            {show("summary") && <UpcomingPayments bundle={bundle} onOpenItem={(item) => !ro && setEditing({ draft: item, isNew: false })} />}
            {show("plan") && event.budgetMode === "top_down" && !viewOnly && <CategoryAllocation bundle={bundle} onChange={(categories) => onChange({ ...bundle, categories })} />}
            {show("items") && <BudgetLedger
              bundle={bundle}
              readOnly={ro}
              onUpdateItem={ro ? undefined : upsertItem}
              onEditItem={(item) => setEditing({ draft: item, isNew: false })}
              onDeleteItem={ro ? undefined : (item) => void askDeleteItem(item)}
              onAddItem={ro ? undefined : (k) => openNew(k)}
              meParticipantId={me?.id ?? null}
              onComment={storage.mode === "cloud" ? setCommenting : undefined}
              onSaveBill={ro ? undefined : (x) => {
                const amount = String(x.actualAmount ?? x.plannedAmount ?? "");
                openBills(undefined, { vendor: x.vendor || x.title, amount, date: x.dueDate ?? "", currency: x.currency, products: [{ name: x.title, price: amount, serial: "", until: "" }] });
              }}
            />}
            {project && !viewOnly && <ProjectTools bundle={bundle} onChange={onChange} />}
          </>
        )}
        {tab === "talk" && <EventTalk bundle={full} profile={profile} cloud={storage.mode === "cloud"} focus={talkFocus} />}
        {tab === "people" && <ParticipantsManager bundle={full} profile={profile} storage={storage} onChange={onFullChange} notify={notify} monthKey={monthKey} locked={locked} readOnly={viewOnly} canSetAccess={isOwner && !project} />}
        {tab === "qatta" && <SettlementView bundle={bundle} readOnly={ro} onChange={onChange} highlightParticipantId={me?.id} proofs={proofs}
          remind={locked ? undefined : {
            title: monthly && monthKey ? `${event.name}، ${formatMonth(monthKey)}` : event.name,
            cloud: storage.mode === "cloud" && !storage.demo,
            weekly: isOwner && storage.mode === "cloud" && !storage.demo,
            openNow: remindNow,
            onOpened: () => setRemindNow(0),
            url: storage.mode === "cloud" && !storage.demo && !ro && tabs.some((x) => x.key === "share") ? `${siteUrl()}/share/${event.shareToken}` : undefined,
          }} />}
        {tab === "import" && !ro && incoming && (
          <>
          <ReceiptImport key={incoming?.id||"new"} incoming={incoming} openBills={openBills} cancel={clearIncoming}
            event={event}
            categories={
              bundle.categories.length
                ? bundle.categories.map((c) => ({ key: c.key, label: c.name }))
                : (["transport", "lodging", "activities", "food", "supplies"] as CategoryKey[]).map((k) => ({ key: k, label: CATEGORY_LABELS[k] }))
            }
            onAdd={async(rows, meta) => {
              if(!incoming||!rows.length)return;
              const marker=await receiptMarker(incoming,event.id).catch(()=>null);
              if(!marker)return notify("تعذّر التحقق من الفاتورة. أعد المحاولة.");
              const check=receiptLimit(bundle.items,marker,meta.currency,Number(incoming.amount),rows.map(r=>r.amount));
              if(check.exceeds)return notify("سبق تسجيل "+check.prior+" والمتبقي "+check.remaining+" "+meta.currency+" من الفاتورة.");
              if(bundle.items.some(i=>sameReceipt(i.notes,marker))&&!(await ask("سبق إضافة بنود من هذه الفاتورة. هل تريد إضافة المزيد؟")))return;
              const rate=meta.rate;
              clearIncoming();
              const items = rows.map((r) =>
                createItem(event, {
                  title: r.title,
                  ...(r.phaseId?{phaseId:r.phaseId}:{}),
                  categoryKey: r.categoryKey,
                  vendor: meta.vendor,
                  currency: meta.currency,
                  exchangeRate: rate,
                  plannedAmount: r.amount,
                  actualAmount: r.amount,
                  status: "paid",
                  paidByParticipantId: me?.id ?? null,
                  dueDate: meta.date,
                  notes: marker,
                  ...(monthly && monthKey ? { monthKey } : {}),
                }),
              );
              onChange({ ...bundle, items: [...bundle.items, ...items] });
              notify(items.length === 1 ? "أُضيف البند من الفاتورة" : `أُضيف ${items.length} بنود من الفاتورة`);
              setTab("budget");
            }}
          /></>
        )}
        {tab==="import"&&ro&&<p>الإضافة غير متاحة في هذا القسم أو الشهر المغلق.</p>}

        {tab === "planner" && event.type === "trip" && (
          <PlannerTabs
            quickOnly={!!storage.demo}
            full={<TravelAssistant key={event.id} owner={profile.id}
              bundle={bundle}
              onAdd={(items) => {
                onChange({ ...bundle, items: [...bundle.items, ...items] });
                notify(items.length === 1 ? "أُضيف البند للميزانية" : `أُضيف ${items.length} بنود مخططة`);
              }}
              onCancel={cancelPlanned}
              onBook={bookItem}
            />}
            quick={<SmartPlanner
              bundle={bundle}
              onApply={(items) => {
                onChange({ ...bundle, items: [...bundle.items, ...items] });
                notify(`أُضيف ${items.length} بنود مخططة`);
                setTab("budget");
              }}
            />}
          >
            {!ro && <SuggestedItems
              bundle={bundle}
              onEdit={(item) => setEditing({ draft: item, isNew: false })}
              onCancel={cancelPlanned}
              onBook={bookItem}
            />}
          </PlannerTabs>
        )}
        {tab === "share" && tabs.some(t => t.key === "share") && (
            <SharePanel bundle={full} mode={storage.mode} onChange={onFullChange} notify={notify} />
        )}
        {tab === "settings" && tabs.some(t => t.key === "settings") && (
            <EventSettings bundle={full} canDelete={event.ownerId === profile.id} onChange={onChange} onDelete={onDelete} onAddPhases={() => { setWorkView("phases"); setTab("work"); }} />
        )}
      </main>

      <NavBar
        items={[
          ...primaryTabs.map((t) => ({ key: t.key, label: tabLabel(t), icon: t.icon, active: tab === t.key, onClick: () => setTab(t.key) })),
          ...(moreTabs.length === 1
            ? [{ key: moreTabs[0].key, label: tabLabel(moreTabs[0]), icon: moreTabs[0].icon, active: tab === moreTabs[0].key, onClick: () => setTab(moreTabs[0].key) }]
            : moreTabs.length
              ? [{ key: "more", label: "المزيد", icon: "more" as IconName, active: moreTabs.some((t) => t.key === tab), onClick: () => setMoreOpen(true) }]
              : []),
        ]}
        add={ro ? null : { label: monthly ? "إضافة مصروف للشهر" : project ? "إضافة دخل أو مصروف" : "إضافة مصروف", onClick: () => setAdding(true) }}
        context={{ back: event.type === "project" ? "المشاريع" : monthly ? "الشهري" : "الأحداث", name: event.name, onBack }}
      />

      <AddChooser
        open={adding}
        onClose={() => setAdding(false)}
        title={monthly ? "إضافة مصروف للشهر" : project ? "إضافة دخل أو مصروف" : "إضافة مصروف"}
        currency={event.baseCurrency}
        destinations={[{ id: event.id, label: monthly && monthKey ? `${event.name} · ${formatMonth(monthKey)}` : event.name, kind: "" }]}
        destination={event.id}
        onDestination={() => undefined}
        onIncome={project ? (amount, title) => { setAdding(false); quickIncome(amount, title || undefined); } : undefined}
        onManual={(amount, title) => { setAdding(false); quickSpend(amount, title); }}
        onMore={(amount, title) => { setAdding(false); addManual(amount, title); }}
        extras={!project && !monthly ? [
          { key: "refund", label: "مبلغ مسترجع", icon: "undo" as IconName, run: (amount, title) => { setAdding(false); openNew((title && guessCategory(title, bundle.categories)) || undefined, { status: "paid", refund: true, ...(amount ? { actualAmount: -amount } : {}), ...(title ? { title } : {}) }); } },
          { key: "settle", label: "تسجيل تسوية", icon: "swap" as IconName, run: () => { setAdding(false); setTab("qatta"); } },
        ] : undefined}
        onFiles={(files) => { setAdding(false); openBills(files); }}
        onBills={() => { setAdding(false); openBills(); }}
        onPaste={(text) => { setAdding(false); onPasted(text); }}
      />
      <Sheet open={!!incomeForm} onClose={() => setIncomeForm(null)} title={incomeForm?.item ? "تعديل الدخل" : "دخل جديد"}>
        {incomeForm && (
          <IncomeForm key={incomeForm.item?.id ?? "new"} event={event} participants={full.participants} meId={me?.id} initial={incomeForm.item} date={incomeForm.date} amount={incomeForm.amount} title={incomeForm.title} from={incomeForm.from}
            onSave={(item) => {
              const list = full.income ?? [];
              onFullChange({ ...full, income: list.some((i) => i.id === item.id) ? list.map((i) => (i.id === item.id ? item : i)) : [...list, item] });
              setIncomeForm(null);
              notify(incomeForm.item ? "حُفظ الدخل" : "أُضيف الدخل");
            }}
            onDelete={incomeForm.item ? () => {
              onFullChange({ ...full, income: (full.income ?? []).filter((i) => i.id !== incomeForm.item!.id) });
              setIncomeForm(null);
              notify("حُذف الدخل");
            } : undefined} />
        )}
      </Sheet>
      <Sheet open={pasting != null} onClose={() => setPasting(null)} title="لصق رسالة أو حجز">
        {pasting != null && <SmartImport event={event} pasted={pasting} onUse={(draft) => { setPasting(null); openNew(project ? bundle.categories[0]?.key : draft.categoryKey ?? "supplies", project ? { ...draft, categoryKey: undefined } : draft); }} />}
      </Sheet>

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="المزيد">
        <div className="space-y-2">
          {moreTabs.map((t) => (
            <button
              key={t.key}
              onClick={() => {
                setTab(t.key);
                setMoreOpen(false);
              }}
              aria-current={tab === t.key ? "page" : undefined}
              className={cx("press flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-start font-semibold", tab === t.key ? "bg-teal-900 text-white" : "bg-sand-100 text-ink-900 hover:bg-sand-200")}
            >
              <Icon name={t.icon} size={20} />
              {tabLabel(t)}
            </button>
          ))}
        </div>
      </Sheet>

      {/* تعديل الميزانية: النمط يُختار صراحة، ولا يتغير من تلقاء نفسه */}
      <Sheet open={budgetSettings} onClose={() => setBudgetSettings(false)} title="تعديل الميزانية">
        <div className="space-y-4">
          <Field group label="طريقة حساب المخطط">
            <Segmented
              value={event.budgetMode}
              onChange={(v) => onFullChange({ ...full, event: { ...event, budgetMode: v, totalBudget: v === "top_down" && !event.totalBudget ? totals.plannedBase : event.totalBudget } })}
              options={[
                { value: "bottom_up", label: "مجموع البنود" },
                { value: "top_down", label: monthly ? "ميزانية شهرية ثابتة" : "ميزانية كلية ثابتة" },
              ]}
            />
          </Field>
          {event.budgetMode === "top_down" ? (
            <Field label={monthly ? "الميزانية لكل شهر" : "الميزانية الكلية"} hint="البنود تُقارن بهذا الرقم">
              <AmountInput value={event.totalBudget} onCommit={(value) => onFullChange({ ...full, event: { ...event, totalBudget: value ?? 0 } })} />
            </Field>
          ) : (
            <p className="rounded-xl bg-sand-50 px-3 py-2 text-xs text-ink-700">
              المخطط الآن = مجموع مبالغ البنود. لتغييره عدّل البنود نفسها، أو اختر ميزانية ثابتة.
            </p>
          )}
          <Field label="احتياطي %" hint="يُضاف فوق المخطط للطوارئ">
            <AmountInput value={event.contingencyPercent} onCommit={(v) => onFullChange({ ...full, event: { ...event, contingencyPercent: Math.min(100, Math.max(0, v ?? 0)) } })} />
          </Field>
          <Button size="lg" className="w-full" onClick={() => setBudgetSettings(false)}>
            تم
          </Button>
        </div>
      </Sheet>

      <Sheet open={!!commenting} onClose={() => { setCommenting(null); setCommentAt(undefined); }} title={commenting ? `تعليقات: ${commenting.title}` : "تعليقات"}>
        {commenting && (
          <ChatThread compact eventId={event.id} itemId={commenting.id} highlightAt={commentAt} profile={profile} participants={full.participants} canPin={false} isOwner={event.ownerId === profile.id} />
        )}
      </Sheet>

      <Sheet open={startingMonth} onClose={() => setStartingMonth(false)} title="ابدأ الشهر الجديد">
        {startingMonth && (
          <StartMonthForm
            bundle={full}
            onStart={(picks) => {
              const { bundle: next, key } = startNextMonth(full, picks);
              onFullChange(next);
              setPickedMonth(key);
              setStartingMonth(false);
              notify(`بدأ ${formatMonth(key)}`);
            }}
          />
        )}
      </Sheet>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.isNew ? "بند جديد" : "تعديل البند"}>
        {editing && (
          <ItemForm
            key={editing.draft.id ?? "new"}
            event={event}
            participants={monthly && monthKey ? activeParticipants(full, monthKey) : bundle.participants}
            running={running}
            meParticipantId={me?.id}
            monthKey={monthKey}
            categories={event.type !== "trip" ? bundle.categories : undefined}
            initial={editing.draft}
            knownVendors={[...profiledVendors, ...bundle.items.map((i) => i.vendor ?? "")]}
            onSave={(item) => {
              upsertItem(item);
              setEditing(null);
              notify(editing.isNew ? "أُضيف البند" : "حُفظ البند");
              // ردة فعل الرفيق: تجاوز الميزانية بعد الحفظ، أو حفظ عادي
              const after = computeTotals({ ...bundle, items: bundle.items.some((i) => i.id === item.id) ? bundle.items.map((i) => (i.id === item.id ? item : i)) : [...bundle.items, item] });
              if (after.plannedWithContingency > 0 && after.remainingBudget < -0.004 && totals.remainingBudget >= -0.004) buddyReact("over", tr("تجاوزتوا الميزانية بـ {v}", { v: formatMoney(-after.remainingBudget, event.baseCurrency) }));
              else if (editing.isNew && item.status === "paid") buddyReact("saved", tr("انحفظ في {x}", { x: event.name }));
            }}
            onDelete={
              editing.isNew || !editing.draft.id
                ? undefined
                : () => {
                    deleteItem(editing.draft.id!);
                    setEditing(null);
                    notify("حُذف البند");
                  }
            }
          />
        )}
      </Sheet>
    </div>
  );
}

