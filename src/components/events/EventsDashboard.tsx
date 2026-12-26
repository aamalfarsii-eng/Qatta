"use client";
import { ask, tell, askText } from "@/lib/dialog";

import dynamic from "next/dynamic";
import { BrandSignature } from "@/components/brand/BrandMark";
import { useEffect, useState, type ClipboardEvent, type CSSProperties, type ReactNode } from "react";
import type { EventBundle, EventSummary, EventType, Profile } from "@/types/budget";
import { EVENT_TYPE_ICONS, EVENT_TYPE_LABELS, SUPPORTED_CURRENCIES } from "@/types/budget";
import type { NewEventInput } from "@/lib/factory";
import { ChangePasswordForm } from "../auth/ChangePassword";
import { ThemePicker } from "../theme/ThemePicker";
import { BiometricSettings } from "../auth/BiometricSettings";
import { currencySymbol, formatAmount, formatDate, formatMoney, parseAmountInput } from "@/lib/format";
import { DEFAULT_COUNTRY_CODE, formatPhoneDisplay, isValidPhone, normalizePhone } from "@/lib/phone";
import { STUCK_PICK, contactsSupported, isNativeApp, parsePastedPeople, pickContacts, pickProblem, type PickedContact } from "@/lib/contacts";
import { Mascot, MascotLoader } from "../art/Mascot";
import { daysLabel, heroStats, sharedTotals } from "@/lib/heroStats";
import { useCountUp } from "../motion";
import { Badge, Button, canAutoFocus, Card, EmptyState, Field, Segmented, Select, Sheet, TextInput, cx } from "../ui";
import { isoLocal } from "@/lib/quickDates";
import { NotificationsBell } from "../talk/NotificationsBell";
import type { TalkFocus } from "@/lib/talkCore";
import { FeedbackForm } from "../talk/FeedbackForm";
import { Glyph, Icon, IconChip } from "../Icon";
import { GlassTabs } from "../GlassTabs";
import { NavBar } from "../NavBar";
import { ChipRow, SummaryCard } from "../plan/SummaryCard";
import { toLatinDigits } from "@/lib/phone";
import type { OtpAuth } from "@/lib/storage";
import { SmsCode } from "../auth/SmsCode";
import { smsLoginEnabled } from "@/lib/smsFlag";
import { dashboardAlerts, warrantyAlerts, type WarrantyAlert } from "@/lib/alerts";
import { getStorage } from "@/lib/storage";
import { LEGACY_LOCAL_KEY, legacyExport, legacySummary, type LegacySummary } from "@/lib/legacyLocal";
import { LangSwitch } from "../LangSwitch";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";
import { getSupabase } from "@/lib/supabase";
import { getLang } from "@/lib/i18n";
import { PLAN_ADD_EVENT } from "@/components/plan/planEvents";
import { InsightsPanel } from "../insights/InsightsPanel";
import { ALERT_KINDS, readAlertPrefs, writeAlertPrefs, type AlertPrefs } from "@/lib/alertPrefs";

// لون حافة الكرت حسب النوع، مثل كتب AllinLingo
const SPINE: Record<EventType, string> = {
  trip: "var(--color-saffron-500)",
  party: "var(--gold)",
  birthday: "var(--color-saffron-500)",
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
  mode,
  onOpen,
  onArchive,
  onDeleteEvent,
  onCreate,onDuplicate,
  onSignOut,
  isAdmin = false,
  onChangePassword,
  otp,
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
  mode: "cloud" | "local";
  onOpen: (id: string, focus?: TalkFocus) => void;
  /** أرشفة أو إرجاع (للمالك) */
  onArchive?: (id: string, archived: boolean) => void;
  /** حذف نهائي من القائمة (للمالك) */
  onDeleteEvent?: (id: string) => void;
  onDuplicate?:(id:string,name:string)=>Promise<void>;
  onCreate: (input: NewEventInput) => void;
  onSignOut: () => void;
  isAdmin?: boolean;
  onChangePassword: (current: string, next: string) => Promise<void>;
  /** الدخول برسالة: ربط الرقم بالحساب الحالي */
  otp?: OtpAuth;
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
  const [showArchive, setShowArchive] = useState(false);
  const [actionsFor, setActionsFor] = useState<EventSummary | null>(null);
  const archivedCount = visibleEvents.filter((e) => e.archivedAt).length;
  const listed = visibleEvents.filter((e) => (showArchive ? !!e.archivedAt : !e.archivedAt));
  // النوع اللي ننشئه الحين، و«اختيار» لما يكون الزر في الشهري (مصروف البيت)
  const [creating, setCreating] = useState<NewKind | "pick" | null>(null);
  const [account, setAccount] = useState<AccountView | null>(null);
  // المستخدم اللي عنده بيانات ما يحتاج التعريف كل مرة: رأس مضغوط يترك المحتوى فوق الطيّة
  const compact = events.length > 0;


  return (
    <div className="screen-back mx-auto min-h-dvh max-w-6xl">
      <header className="safe-top hero-live relative overflow-hidden rounded-b-[32px] pb-5 pt-6 text-white">
        <span aria-hidden className="aurora"><i /><i /><i /></span>
        <div className="relative flex items-center justify-between gap-3 px-5">
          <BrandSignature width={92} className="shrink-0" />
          <div className="flex items-center gap-2">
          <button type="button" onClick={()=>{openBills();window.scrollTo(0,0)}} className="press min-h-11 rounded-full bg-white/15 px-3 text-sm font-semibold">فواتيري</button>
          {mode === "cloud" && <NotificationsBell userId={profile.id} onOpenEvent={onOpen} />}
          </div>
        </div>
        <div className={cx("relative px-5", compact ? "pt-4" : "pt-8")}>
          <p className="text-sm text-teal-100">أهلاً {profile.displayName}</p>
          <h1 className="title-xl mt-1">{isHome ? "الشهري" : projects ? "مشاريعك" : "أحداثك"}</h1>
          <p className={cx("lede mt-2 max-w-[30ch] text-teal-100", compact && "sr-only")}>
            {isHome
              ? "مصروف بيتك ومصاريفك المشتركة مع أهلك وربعك، شهراً بشهر."
              : projects
                ? "كل مشروع بمراحله وبنوده، والمصروف منه أول بأول."
                : "سفرة أو حفلة أو مناسبة: خطّط، وسجّل المدفوع، وقسّم بالعدل."}
          </p>
        </div>
        {!isHome && !loading && listed.length > 0 && !showArchive && <HeroPulse events={listed} />}
      </header>

      {/* قسما «الشهري» بنفس الرأس ونفس البطاقة والمسافات، حتى لا تقفز الصفحة عند التبديل */}
      <main className={cx("pb-nav px-4 pt-3", isHome ? "space-y-4" : "space-y-5")}>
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
        {projects && !showArchive && projectsTop}
        {showList && loading && <MascotLoader compact />}
        {shared && !loading && visibleEvents.length > 0 && (
          <ChipRow
            label="قائمة المصاريف المشتركة"
            chips={[
              { key: "live", label: "الحالية" },
              ...(archivedCount > 0 || showArchive ? [{ key: "archive" as const, label: `الأرشيف (${archivedCount})` }] : []),
            ]}
            value={showArchive ? "archive" : "live"}
            onChange={(k) => setShowArchive(k === "archive")}
            addLabel={NEW_LABEL.monthly}
            onAdd={() => setCreating("monthly")}
          />
        )}
        {shared && !loading && !showArchive && listed.length > 0 && <SharedSummary events={listed} />}
        {showList && !shared && showArchive && (
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-sand-100 px-4 py-3">
            <p className="text-sm font-bold text-ink-700"><Icon name="archive" size={16} /> الأرشيف: {archivedCount}</p>
            <Button size="sm" variant="ghost" onClick={() => setShowArchive(false)}>رجوع للقائمة</Button>
          </div>
        )}
        {showList && !loading && !showArchive && <AlertsCard events={listed} onOpen={onOpen} owner={profile.id} openBills={openBills} />}
        {showList && !loading && listed.length === 0 && !showArchive && (
          <EmptyState art={<Mascot mood="hello" size={150} className="mx-auto" />} title={EMPTY[listKind].title}>
            {EMPTY[listKind].body}
            <Button className="mx-auto mt-4 flex" onClick={() => setCreating(listKind)}>
              <Icon name="plus" size={16} /> {NEW_LABEL[listKind]}
            </Button>
          </EmptyState>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {showList && listed.map((e, i) => {
          const over = e.actualTotal > e.plannedTotal && e.plannedTotal > 0;
          const pct = e.plannedTotal > 0 ? Math.min(100, (e.actualTotal / e.plannedTotal) * 100) : 0;
          const ended = !!e.archivedAt || (e.type !== "monthly" && !!e.endDate && e.endDate < new Date().toISOString().slice(0, 10));
          return (
            <Card key={e.id} className={cx("spine lift rise cursor-pointer p-4", ended && "is-done")} style={{ "--spine": SPINE[e.type], "--d": `${Math.min(i, 8) * 60}ms` } as CSSProperties} onClick={() => onOpen(e.id)} role="button" tabIndex={0} onKeyDown={(ev) => ev.key === "Enter" && onOpen(e.id)}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                <IconChip e={EVENT_TYPE_ICONS[e.type]} size={20} />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-teal-700">{EVENT_TYPE_LABELS[e.type]}</p>
                  <p className="mt-0.5 truncate font-display text-xl font-bold leading-snug text-ink-900">{e.name}</p>
                  <p className="text-xs text-ink-500">
                    {e.participantCount} مشارك{e.startDate ? `، ${formatDate(e.startDate)}` : ""}
                  </p>
                </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {!e.isOwner && <Badge tone="saffron">مُضاف إليه</Badge>}
                  {e.isOwner && (onArchive || onDeleteEvent) && (
                    <button
                      type="button"
                      aria-label={`خيارات ${e.name}`}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setActionsFor(e);
                      }}
                      onKeyDown={(ev) => ev.stopPropagation()}
                      className="press grid h-8 w-8 place-items-center rounded-full text-lg leading-none text-ink-500 hover:bg-sand-100"
                    >
                      <Icon name="more" size={20} />
                    </button>
                  )}
                </div>
              </div>
              {e.projectStats && <div className="mt-3 text-sm">
                <div className="flex justify-between font-bold"><span>{e.projectStats.restricted?"إنجاز مهامي":"إنجاز المشروع"}</span><span>{e.projectStats.progress}٪</span></div>
                <div className="my-2 h-2 overflow-hidden rounded-full bg-sand-100"><div className={cx("h-full rounded-full bg-teal-700", e.projectStats.progress > 0 && "bar-grow bar-grow-soft")} style={{width:e.projectStats.progress+"%"}} /></div>
                <div className="flex flex-wrap gap-3 text-xs">
                  {!!e.projectStats.late && <span className="n-down">متأخرة {e.projectStats.late}</span>}
                  {!!e.projectStats.review && <span>بانتظار الاعتماد {e.projectStats.review}</span>}
                </div>
              </div>}
              {!e.projectStats?.restricted && <>
              {e.projectStats && <div className="mt-3 text-xs text-ink-500">المصروف من الميزانية</div>}
              <div className="mt-4 flex items-baseline justify-between gap-2">
                <b className={cx("num text-lg font-bold", e.actualTotal <= 0.004 ? "text-ink-900" : over ? "n-down" : "n-up")}>{formatMoney(e.actualTotal, e.baseCurrency)}</b>
                <span className="text-xs text-ink-500">
                  من أصل <span className="num">{formatMoney(e.plannedTotal, e.baseCurrency)}</span>
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-teal-900/[0.07]">
                <div className={cx("bar-fill h-full rounded-full", pct > 0 && "bar-grow bar-grow-soft", over ? "bg-over-600" : "bg-teal-700")} style={{ width: `${pct}%`, animationDelay: `${Math.min(i, 8) * 60 + 250}ms` }} />
              </div>
              </>}
            </Card>
          );
        })}
        </div>
        {showList && !shared && !showArchive && archivedCount > 0 && (
          <button type="button" onClick={() => setShowArchive(true)} className="press mx-auto block rounded-full px-4 py-2 text-sm font-semibold text-teal-700 hover:bg-sand-100">
            <Icon name="archive" size={16} /> الأرشيف ({archivedCount})
          </button>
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
          label: showList ? NEW_LABEL[listKind] : "إضافة لمصروف البيت",
          // داخل مصروف البيت: الزر يضيف سطرًا للشهر نفسه، لا حدثًا أو مشروعًا جديدًا
          onClick: () => (showList ? setCreating(listKind) : mode === "cloud" && !demoMode() ? window.dispatchEvent(new Event(PLAN_ADD_EVENT)) : setCreating("pick")),
        }}
      />

      <Sheet open={!!actionsFor} onClose={() => setActionsFor(null)} title={actionsFor?.name ?? ""}>
        {actionsFor && (
          <div className="space-y-3">
            {onDuplicate&&actionsFor.isOwner&&actionsFor.type!=="monthly"&&actionsFor.type!=="project"&&<Button className="w-full" variant="secondary" onClick={async ()=>{
              const name=(await askText("اسم الحدث الجديد. تُنسخ الميزانية والبنود المخططة بأسعارها السابقة دون المشاركين أو المواعيد أو المدفوعات.","نسخة من "+actionsFor.name))?.trim();
              if(name){setActionsFor(null);void onDuplicate(actionsFor.id,name)}
            }}>نسخ خطة الحدث</Button>}
            {onArchive && (
              <Button
                size="lg"
                variant="secondary"
                className="w-full"
                onClick={() => {
                  onArchive(actionsFor.id, !actionsFor.archivedAt);
                  setActionsFor(null);
                }}
              >
                {actionsFor.archivedAt ? <><Icon name="undo" size={18} /> إرجاع من الأرشيف</> : <><Icon name="archive" size={18} /> نقل للأرشيف</>}
              </Button>
            )}
            <p className="text-xs text-ink-500">
              {actionsFor.archivedAt ? "يرجع للقائمة كما كان." : "يختفي من القائمة عندك وعند المشاركين، وتقدر ترجعه من «الأرشيف» متى ما بغيت. ما يُحذف شيء."}
            </p>
            {onDeleteEvent && (
              <Button
                size="lg"
                variant="danger"
                className="w-full"
                onClick={async () => {
                  if (!(await ask(`حذف «${actionsFor.name}» نهائياً؟ تُحذف كل بنوده ومشاركيه وتسوياته، ولا يمكن إرجاعه.`))) return;
                  onDeleteEvent(actionsFor.id);
                  setActionsFor(null);
                }}
              >
                حذف نهائي
              </Button>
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
            onDone={() => {
              setAccount(null);
              onPasswordChanged?.();
            }}
          />
        )}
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
            onSubmit={(input) => {
              onCreate(input);
              setCreating(null);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

type MonthlyTab = "house" | "shared";
type NewKind = "event" | "project" | "monthly";
const NEW_LABEL: Record<NewKind, string> = { event: "حدث جديد", project: "مشروع جديد", monthly: "مصروف مشترك جديد" };
const EMPTY: Record<NewKind, { title: string; body: string }> = {
  event: { title: "لا توجد أحداث بعد", body: "ابدأ بإنشاء سفرة أو حفلة، وأضف أصحابك برقم الجوال." },
  project: { title: "لا توجد مشاريع بعد", body: "أنشئ مشروعًا وسجّل بنوده ومصاريفه." },
  monthly: { title: "ما عندك مصروف مشترك بعد", body: "للاستراحة أو الشقة أو أي مصروف يتقاسمه أكثر من شخص كل شهر: لكل شهر بنوده وتسويته، ومن دخل ومن طلع." },
};

/** حدث جديد: الاسم والنوع فقط. التواريخ والعملة والميزانية لاحقاً من «تعديل الخطة» والإعدادات */
function NewEventForm({ onSubmit, kind }: { kind: NewKind; onSubmit: (input: NewEventInput) => void }) {
  const project = kind === "project";
  const [name, setName] = useState("");
  const [type, setType] = useState<EventType>(kind === "project" ? "project" : kind === "monthly" ? "monthly" : "trip");
  const [mode, setMode] = useState<"total" | "items">("total");
  const [total, setTotal] = useState("");
  const [rows, setRows] = useState<{ id: number; title: string; amount: string }[]>([{ id: 1, title: "", amount: "" }]);
  const [people, setPeople] = useState<{ id: number; name: string; phone: string }[]>([]);
  const monthly = type === "monthly";
  // التواريخ والعملة من البداية، حتى لا تبدأ رحلة سويسرا بالريال ثم تحتاج تحويلًا لاحقًا
  const [currency, setCurrency] = useState("SAR");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const badDates = !!from && !!to && to < from;
  const phoneOf = (t: string) => (t.trim() ? normalizePhone(t, DEFAULT_COUNTRY_CODE) : null);
  const badPhone = people.some((p) => p.phone.trim() && !isValidPhone(phoneOf(p.phone)));
  const setPerson = (id: number, patch: Partial<{ name: string; phone: string }>) => setPeople((xs) => xs.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const [canPick, setCanPick] = useState(false);
  useEffect(() => setCanPick(contactsSupported()), []);
  const [pickMsg, setPickMsg] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  // لو رجع للصفحة والقائمة ما ردّت، نقول له بدل ما يبقى ينتظر بدون شي
  useEffect(() => {
    // في التطبيق القائمة داخل الصفحة نفسها، فما يحتاج هذا التنبيه
    if (!picking || isNativeApp()) return;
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
    const base = { name, type, ...(participants.length ? { participants } : {}), ...(!project && !monthly ? { baseCurrency: currency, startDate: from || null, endDate: to || from || null } : {}) };
    if (monthly) return onSubmit(base);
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
      {!monthly && (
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
                      className="press grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-400 hover:bg-sand-100"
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
                {itemsSum > 0 && <span className="text-sm text-ink-500">المجموع <span className="num">{formatMoney(itemsSum, "SAR")}</span></span>}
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
                    className="min-w-0 flex-[3]"
                  />
                  <TextInput
                    inputMode="tel"
                    dir="ltr"
                    value={p.phone}
                    onChange={(e) => setPerson(p.id, { phone: toLatinDigits(e.target.value) })}
                    placeholder="05x (اختياري)"
                    aria-label={`جوال المشارك ${i + 1}`}
                    aria-invalid={bad || undefined}
                    className={cx("min-w-0 flex-[3] text-left tabular-nums", bad && "!border-over-600/60")}
                  />
                  <button
                    type="button"
                    onClick={() => setPeople((xs) => xs.filter((x) => x.id !== p.id))}
                    className="press grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-400 hover:bg-sand-100"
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

type AccountView = "menu" | "theme" | "password" | "name" | "feedback" | "sms" | "delete" | "alerts" | "insights" | "bio";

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
    <p className="rounded-xl bg-over-50 px-3 py-3 text-sm leading-relaxed text-over-700">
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
const ACCOUNT_TITLES: Record<AccountView, string> = { menu: "حسابي", theme: "المظهر", password: "تغيير الرمز السري", name: "تعديل الاسم", feedback: "اقترح علينا", sms: "الدخول برسالة SMS", delete: "حذف الحساب", alerts: "التنبيهات", insights: "التحليل الذكي", bio: "القفل بالبصمة" };

function AccountMenu({ profile, isAdmin, canFeedback, canSms, onPick, onSignOut, onExport, onDeleteAccount }: { profile: Profile; isAdmin: boolean; canFeedback: boolean; canSms: boolean; onPick: (v: AccountView) => void; onSignOut: () => void; onExport?: () => Promise<void>; onDeleteAccount?: () => Promise<void> }) {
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
          <span className="block text-xs text-ink-600">رحلاتك ومشاريعك وبيتك وفواتيرك في نظرة وحدة</span>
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
          className="mx-auto block min-h-11 px-3 text-sm font-semibold text-over-700 underline"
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

/** تنبيهات مالية أعلى القائمة: دفعات متأخرة أو قريبة، وتجاوز الميزانية */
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
  const db = getSupabase();
  useEffect(() => { void pushState().then(setState).catch(() => setState("unsupported")); }, []);
  if (!db || state === "loading" || state === "unconfigured") return null;
  const toggle = async () => {
    setBusy(true); setErr("");
    try { setState(state === "on" ? await disablePush(db) : await enablePush(db, getLang())); }
    catch { setErr("تعذّر تفعيل الإشعارات الآن. حاول مرة ثانية."); }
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
      {state === "on" && <p className="text-xs font-semibold text-save-600">مفعّلة على هذا الجهاز</p>}
      {state === "denied" && <p className="text-xs text-over-600">الإشعارات محظورة لهذا الموقع. فعّلها من إعدادات المتصفح ثم ارجع هنا.</p>}
      {state === "unsupported" && <p className="text-xs text-ink-500">هذا المتصفح لا يدعم الإشعارات. في آيفون: أضف حسبة للشاشة الرئيسية ثم افتحها من الأيقونة.</p>}
      {err && <p role="alert" className="text-xs text-over-600">{err}</p>}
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
      <p className="text-xs leading-relaxed text-ink-500">تظهر التنبيهات المالية أعلى قائمة الأحداث والمشاريع. الإعداد محفوظ على هذا الجهاز.</p>
    </div>
  );
}

/** ضمانات قريبة الانتهاء من أرشيف الفواتير على هذا الجهاز (لا يُنشئ الأرشيف إن لم يوجد) */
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

function AlertsCard({ events, onOpen, owner, openBills }: { events: EventSummary[]; onOpen: (id: string) => void; owner: string; openBills: () => void }) {
  const prefs = useAlertPrefs();
  const alerts = dashboardAlerts(events).filter((a) => prefs[a.kind]);
  const warranties = useWarranties(owner).filter(() => prefs.warranty);
  if (!alerts.length && !warranties.length) return null;
  const shown = alerts.slice(0, 4);
  const wShown = warranties.slice(0, Math.max(1, 4 - shown.length));
  return (
    <section aria-label="تنبيهات مالية" className="rounded-2xl border border-saffron-500/40 bg-saffron-100/70 p-3">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-bold text-saffron-800">
        <Icon name="bell" size={16} /> تنبيهات ({alerts.length + warranties.length})
      </h2>
      <ul className="divide-y divide-saffron-500/20">
        {shown.map((a) => (
          <li key={a.eventId + a.kind}>
            <button type="button" onClick={() => onOpen(a.eventId)} className="press flex min-h-11 w-full items-center justify-between gap-3 py-2 text-start text-sm">
              <span className="min-w-0">
                <b className={cx("block", a.kind === "overdue" || a.kind === "over" ? "text-over-600" : "text-saffron-800")}>{a.text}</b>
                <span className="block truncate text-xs text-ink-700">{a.name}</span>
              </span>
              <span className="num shrink-0 font-semibold text-ink-900">{formatMoney(a.amount, a.currency)}</span>
            </button>
          </li>
        ))}
        {wShown.map((w) => (
          <li key={w.billId + w.product + w.until}>
            <button type="button" onClick={() => { openBills(); window.scrollTo(0, 0); }} className="press flex min-h-11 w-full items-center justify-between gap-3 py-2 text-start text-sm">
              <span className="min-w-0">
                <b className="block text-saffron-800">{w.days === 0 ? "ينتهي الضمان اليوم" : `ينتهي الضمان بعد ${w.days} ${w.days === 1 ? "يوم" : w.days <= 10 ? "أيام" : "يومًا"}`}</b>
                <span className="block truncate text-xs text-ink-700">{w.product}{w.vendor ? " · " + w.vendor : ""}</span>
              </span>
              <bdi className="num shrink-0 text-xs text-ink-700">{w.until}</bdi>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** ملخص المصاريف المشتركة بنفس بطاقة مصروف البيت. أرقام كل مصروف هي أرقام آخر شهر فيه */
function SharedSummary({ events }: { events: EventSummary[] }) {
  const s = sharedTotals(events);
  const money = (v: number) => (s.currency ? formatMoney(v, s.currency) : "—");
  const left = s.planned - s.spent;
  return (
    <SummaryCard
      title="المصاريف المشتركة"
      subtitle="آخر شهر لكل مصروف"
      label="المصروف حتى الآن"
      value={s.currency ? money(s.spent) : "عملات مختلفة"}
      pct={s.currency && s.planned > 0 ? Math.min(100, (s.spent / s.planned) * 100) : 0}
      tiles={[
        { label: "النشطة", value: s.count, hint: "مصروف مشترك" },
        { label: "المخطط", value: s.planned > 0 ? money(s.planned) : "—", hint: "لآخر شهر" },
        { label: "المتبقي", value: s.planned > 0 ? money(left) : "—", hint: "من المخطط" },
      ]}
      footer={s.over > 0 && `${s.over} فوق الميزانية`}
    />
  );
}

/** الرأس الحي: أرقام القائمة نفسها بدل صورة ثابتة، تعدّ عند الظهور */
function HeroPulse({ events }: { events: EventSummary[] }) {
  const s = heroStats(events, isoLocal(new Date()));
  const [spent] = useCountUp(s.spent?.amount ?? 0, 900);
  const chips: { k: string; label: ReactNode; tone?: "warn" | "live" }[] = [];
  if (s.ongoing) chips.push({ k: "on", label: <>الآن: <b className="font-semibold">{s.ongoing}</b></>, tone: "live" });
  else if (s.next) chips.push({ k: "next", label: <><b className="font-semibold">{s.next.name}</b> {daysLabel(s.next.days)}</> });
  if (s.over) chips.push({ k: "over", label: `${s.over} فوق الميزانية`, tone: "warn" });
  return (
    <div className="relative mt-4 px-5">
      <div className="hero-stat-row stagger flex items-end gap-5">
        <div>
          <p className="text-xs text-white/70">نشطة</p>
          <p className="num text-3xl font-semibold leading-none">{s.active}</p>
        </div>
        {s.spent && (
          <div className="min-w-0">
            <p className="text-xs text-white/70">مصروف حتى الآن</p>
            <p className="num truncate text-3xl font-semibold leading-none">
              {formatAmount(Math.round(spent), s.spent.currency)}
              <span className="ms-1 text-xs text-white/70">{currencySymbol(s.spent.currency)}</span>
            </p>
          </div>
        )}
      </div>
      {chips.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {chips.map((c) => (
            <span key={c.k} className={cx("hero-chip pop-in inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs", c.tone === "warn" && "is-warn")}>
              {c.tone === "live" && <span className="live-dot" aria-hidden />}
              {c.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
