"use client";

// التطبيق الرئيسي: تسجيل الدخول برقم الجوال ← لوحة الأحداث ← مساحة عمل الحدث
// الحفظ تلقائي (مع تأخير بسيط) عبر طبقة التخزين الموحدة (Supabase أو محلي).

import { SHARE_IN_EVENT, takePendingShare } from "@/lib/native";
import { parseExpenseText } from "@/lib/parseExpense";
import { decodeZatcaQr } from "@/lib/zatcaQr";
import { clearWidget } from "@/lib/widget";
import { BrandMark } from "@/components/brand/BrandMark";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";
import type { EventBundle, EventSummary, Profile } from "@/types/budget";
import { PhoneLogin } from "@/components/auth/PhoneLogin";
import { VerifyPhone } from "@/components/auth/VerifyPhone";
import { FirstSmsEntry } from "@/components/auth/FirstSmsEntry";
import { smsLoginEnabled } from "@/lib/smsFlag";
import type { DashboardSection } from "@/components/events/EventsDashboard";
import type { TalkFocus } from "@/lib/talkCore";
import { Sheet, useToast } from "@/components/ui";
import { MascotLoader } from "@/components/art/Mascot";
import { copyEventPlan,createEventBundle, touch, type NewEventInput } from "@/lib/factory";
import { hasStoredSession, showSplash } from "@/lib/boot";
import { signupBundle, transferBundle } from "@/lib/signupBundle";
import { shareToken } from "@/lib/ids";
import { canSpend, claimGift, creationKind, forgetPoints, loadPoints, onSpent, tellSpent } from "@/lib/points";
import { DEMO_KEY, type DemoDb } from "@/lib/demo";
import { exitDemo, getDemoStorage, getStorage, summarize } from "@/lib/storage";
import { runHousekeeping } from "@/lib/housekeeping";
import { setHomeCountry } from "@/lib/phone";
import { clearPlanSnapshot, warmPlan } from "@/lib/planCache";
import { clearEventsSnapshot, isFresh, putSummary, readEventsSnapshot, writeEventsSnapshot } from "@/lib/eventsCache";
import { getPlanStore } from "@/lib/planStorage";
import { prefetchEventTools } from "@/components/events/lazyTools";

import dynamic from "next/dynamic";
import type { Bill } from "@/lib/bills";
import {listenBills} from "@/lib/autoBills";
import {myRole,canLead} from "@/lib/project";
// أقسام التطبيق لا تُحمَّل في شاشة الدخول: تنزل بعد الدخول فقط (تقليل جافاسكربت أول زيارة)
// وقت الفتح: «حصّوله» تجمع العملات بدل نص ثابت
const Loading=()=> <div className="mx-auto max-w-3xl space-y-4 px-4 pt-8" aria-busy="true">
  <MascotLoader compact/>
  <div className="space-y-3 motion-safe:animate-pulse" aria-hidden="true">
    <div className="h-16 rounded-2xl bg-ink-900/10"/>
    <div className="grid grid-cols-2 gap-3"><div className="h-24 rounded-2xl bg-ink-900/10"/><div className="h-24 rounded-2xl bg-ink-900/10"/></div>
  </div>
</div>;
const EventsDashboard=dynamic(()=>import("@/components/events/EventsDashboard").then(m=>m.EventsDashboard),{ssr:false,loading:Loading});
const EventWorkspace=dynamic(()=>import("@/components/events/EventWorkspace").then(m=>m.EventWorkspace),{ssr:false,loading:Loading});
const DemoPreview = dynamic(() => import("@/components/DemoPreview"), { ssr: false, loading: Loading });
const PlanHome=dynamic(()=>import("@/components/plan/PlanHome").then(m=>m.PlanHome),{ssr:false,loading:Loading});
const MyTasks=dynamic(()=>import("@/components/projects/MyTasks").then(m=>m.MyTasks),{ssr:false});
const Bills=dynamic(()=>import("@/components/bills/Bills"),{ssr:false,loading:Loading});
import {isMonthly,latestMonthKey} from "@/lib/monthly";
import {watchAutoTheme} from "@/lib/theme";
import {outboxKey,acknowledgeOutbox,enqueue,isNetworkError,parseOutbox,type Outbox} from "@/lib/outbox";
import {bundleChanged,mergeBundles} from "@/lib/merge";
import {afterBack,pushBack} from "@/lib/backStack";
import {getSupabase} from "@/lib/supabase";
import {getLang, t} from "@/lib/i18n";
import { forgetUnlock } from "@/lib/biometric";
import {opensFeedback,pushTarget,syncPush} from "@/lib/push";
const DestinationReview=dynamic(()=>import("@/components/bills/DestinationReview"),{ssr:false});
type SyncState = "idle" | "saving" | "saved" | "error" | "offline";

export default function Home() {
  // وضع التجربة يبدّل التخزين إلى بيانات نموذجية محلية، ويبقى بعد إعادة تحميل الصفحة في نفس الجلسة
  const [storage, setStorage] = useState(() => (typeof window !== "undefined" && window.sessionStorage.getItem("qatta-demo") === "1" ? getDemoStorage() : getStorage()));
  const demo = !!storage.demo;
  const [loginMode, setLoginMode] = useState<"signin" | "signup">("signin");
  // التطبيق يفتح دائمًا على «نظرة عامة» (نبض حِسبة)، ويبقى القسم المختار ما دامت الصفحة مفتوحة
  const [dashboardSection, setDashboardSection] = useState<DashboardSection>("pulse");
  const [booting, setBooting] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [taskFocus,setTaskFocus]=useState<string>();
  const [atInvoices,openAtInvoices]=useState(false);
  const [events, setEvents] = useState<EventSummary[]>([]);
  // حالة القائمة: لا شيء بعد، نسخة محفوظة تُحدَّث الآن، محدّثة، أو تعذّر تحديثها
  const [listState, setListState] = useState<"empty" | "saved" | "fresh" | "stale" | "failed">("empty");
  const listFor = useRef<string | null>(null);
  const listSeq = useRef(0);
  const listAt = useRef<number | undefined>(undefined);
  const [bundle, setBundle] = useState<EventBundle | null>(null);
  const [archive,showArchive]=useState<{files?:File[],seed?:Partial<Bill>,long?:boolean}|null>(null);
  const [review,reviewBill]=useState<{bill:Bill;group:EventBundle[];file?:Blob;personal?:boolean}|null>(null);
  const [incoming,receive]=useState<{id:string,bill:Bill}|null>(null);
  const [syncLabel,label]=useState("");
  const uid=profile?.id;
  // أرقام المشاركين المكتوبة بصيغة محلية تُقرأ بدولة صاحب الحساب. تُضبط قبل رسم الشاشات التي تستعملها
  useMemo(() => setHomeCountry(profile?.phoneNormalized), [profile?.phoneNormalized]);
  useEffect(()=>watchAutoTheme(),[]);
  useEffect(()=>{
    label("");
    if(uid&&storage.mode==="cloud")return listenBills(uid,label);
  },[uid,storage]);
  const [demoBills, setDemoBills] = useState(false);
  function openBills(files?:File[],seed?:Partial<Bill>,long?:boolean){
    if (demo) {
      if (files?.length || seed) notify("لم يتم رفع أي ملف. حفظ الفواتير يتطلب حسابًا.");
      else setDemoBills(true);
      return;
    }
    cameFrom.current=bundle?window.scrollY:null;
    showArchive({files,seed,long});window.scrollTo(0,0);
  }
  // «شارك إلى حسبة» من تطبيق ثاني: الصور والـPDF تفتح الفواتير جاهزة للقراءة، ونص رسالة البنك يُقرأ محليًا
  const openBillsRef = useRef(openBills);
  openBillsRef.current = openBills;
  useEffect(() => {
    if (!profile) return;
    const take = () => {
      const s = takePendingShare();
      if (!s) return;
      if (s.files.length) return openBillsRef.current(s.files);
      const z = decodeZatcaQr(s.text.trim());
      if (z) return openBillsRef.current(undefined, { vendor: z.seller, amount: String(z.total), currency: "SAR", ...(z.date ? { date: z.date } : {}), notes: "" });
      const p = parseExpenseText(s.text);
      openBillsRef.current(undefined, {
        vendor: p.vendor ?? "",
        amount: p.amount != null ? String(p.amount) : "",
        currency: p.currency ?? "SAR",
        ...(p.date ? { date: p.date } : {}),
        notes: s.text.slice(0, 500),
      });
    };
    take();
    window.addEventListener(SHARE_IN_EVENT, take);
    return () => window.removeEventListener(SHARE_IN_EVENT, take);
  }, [profile]);
  // الحدث يبقى مفتوحًا خلف شاشة الفواتير، فنرجع لنفس التبويب ونفس الموضع
  const cameFrom=useRef<number|null>(null);
  const covered=!!archive||!!review;
  useLayoutEffect(()=>{
    if(covered||cameFrom.current==null)return;
    const y=cameFrom.current;cameFrom.current=null;window.scrollTo(0,y);
    // رجوع التاريخ يعيد المتصفح لموضع قديم بعد لحظة، فنثبّت الموضع بعده
    void afterBack().then(()=>{if(cameFrom.current==null)window.scrollTo(0,y)});
  },[covered]);
  const [sync, setSync] = useState<SyncState>("idle");
  const [isAdmin, setIsAdmin] = useState(false);
  // وين نفتح الحدث لما يجي من إشعار (المحادثة، الاقتراحات، تعليقات بند)
  const [focus, setFocus] = useState<(TalkFocus & { n: number }) | null>(null);
  const [toast, notify] = useToast();

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<EventBundle | null>(null);

  // بدء التشغيل: استعادة الجلسة (العنوان الحقيقي يظهر فقط بعد تجاوز بوابة الوصول)
  useEffect(() => {
    // مستخدم سبق له الدخول على هذا الجهاز: نبدأ تنزيل اللوحة بالتوازي مع استعادة الجلسة
    try {
      if (hasStoredSession(window.localStorage)) {
        void import("@/components/events/EventsDashboard");
      }
    } catch {}
    storage
      .getCurrentProfile()
      .then(setProfile)
      .catch(() => setProfile(null))
      .finally(() => setBooting(false));
  }, [storage]);

  // العنوان الحقيقي يظهر فقط داخل التطبيق بعد تجاوز بوابة الوصول
  useEffect(() => {
    document.title = bundle ? `${bundle.event.name} — حسبة` : "حسبة — ميزانية الرحلات والمناسبات والقطة";
  }, [booting, profile, bundle]);

  const refreshEvents = useCallback(
    async (p: Profile) => {
      const seq = ++listSeq.current;
      const cloud = storage.mode === "cloud";
      // حساب جديد على الشاشة: نعرض آخر قائمة محفوظة له فورًا، ثم نحدّثها دون إخفائها
      if (listFor.current !== p.id) {
        const snap = cloud ? readEventsSnapshot(p.id) : null;
        listFor.current = p.id;
        listAt.current = undefined;
        setEvents(snap ?? []);
        setListState(snap ? "saved" : "empty");
      } else setListState((s) => (s === "failed" ? "empty" : s));
      try {
        const list = await storage.listEvents(p);
        if (seq !== listSeq.current || listFor.current !== p.id) return;
        listAt.current = Date.now();
        setEvents(list);
        setListState("fresh");
      } catch (e) {
        if (seq !== listSeq.current || listFor.current !== p.id) return;
        setListState((s) => (s === "empty" ? "failed" : "stale"));
        notify(e instanceof Error ? e.message : "تعذّر تحميل الأحداث");
      }
    },
    [storage, notify],
  );

  useEffect(() => {
    if (!profile) return;
    refreshEvents(profile);
    // بعد الدخول وبوقت الفراغ: تجهيز أدوات الحدث، وتنظيف بقايا التخزين مرة باليوم
    runHousekeeping();
    const net=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection;
    if(net?.saveData||["slow-2g","2g","3g"].includes(net?.effectiveType||""))return;
    prefetchEventTools();
    // مصروف البيت يتجهز بالخلفية، عشان أول ما تفتحه يطلع على طول
    if (!demo && window.localStorage.getItem("qatta-section") !== "home") {
      const warm = () => void warmPlan(profile, getPlanStore());
      if ("requestIdleCallback" in window) window.requestIdleCallback(warm, { timeout: 4000 });
      else setTimeout(warm, 1500);
    }
  }, [profile, refreshEvents]);

  // القائمة المحدّثة تُحفظ على الجهاز للفتحة القادمة
  useEffect(() => {
    if (uid && storage.mode === "cloud" && listState === "fresh" && listFor.current === uid) writeEventsSnapshot(uid, events);
  }, [uid, storage, events, listState]);

  /** يحدّث ملخص حدث واحد في القائمة دون طلب القائمة كلها */
  const noteEvent = useCallback((b: EventBundle, p: Profile) => {
    listSeq.current += 1; // قائمة طُلبت قبل هذا التعديل لا تُعرض فوقه
    setEvents((xs) => putSummary(xs, summarize(b, p)));
  }, []);

  useEffect(() => {
    if (!profile) return setIsAdmin(false);
    storage.isAdmin().then(setIsAdmin).catch(() => setIsAdmin(false));
  }, [profile, storage]);

  // فتح حدث من الرابط ?event=ID (مفيد لروابط التطبيق العميقة)
  useEffect(() => {
    if (!profile) return;
    const id = new URLSearchParams(window.location.search).get("event");
    const to = pushTarget(window.location.search);
    if (id) openEvent(id, to?.talk ? { view: to.talk } : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  // الحفظ بالدور: كل حفظ ينتظر اللي قبله، فما يسبق تعديل جديد إنشاء الحدث على الخادم
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const inFlight = useRef(0);
  // آخر نسخة متزامنة مع الخادم لكل حدث: «الأساس» للدمج عند إرسال تعديلات حُفظت دون اتصال
  const synced = useRef(new Map<string, EventBundle>());
  const boxKey = outboxKey(storage.mode === "cloud" ? profile?.id ?? null : null);
  const readBox = useCallback((): Outbox => { try { return boxKey ? parseOutbox(localStorage.getItem(boxKey)) : {}; } catch { return {}; } }, [boxKey]);
  const writeBox = useCallback((box: Outbox) => { try { if (boxKey) Object.keys(box).length ? localStorage.setItem(boxKey, JSON.stringify(box)) : localStorage.removeItem(boxKey); } catch {} }, [boxKey]);
  const offlineTold = useRef(false);

  /** يرسل تعديلًا معلّقًا: يجلب نسخة الخادم ويدمج معها ثلاثيًا بدل الكتابة فوق تعديلات الآخرين */
  const sendQueued = useCallback(async (id: string, latest?: EventBundle): Promise<EventBundle | null> => {
    const box = readBox();
    const entry = box[id];
    const acknowledge = () => {
      const current = readBox();
      const next = acknowledgeOutbox(current, id, entry);
      if (next === current) return false;
      writeBox(next);
      return true;
    };
    if (!entry && !latest) return null;
    const mine = latest ?? entry!.mine;
    const base = entry ? entry.base : synced.current.get(id) ?? null;
    const theirs = await storage.getBundle(id);
    // حدث أُنشئ دون اتصال ولم يصل الخادم قط: يُرسل كما هو
    if (!theirs && !base) {
      await storage.saveBundle(mine);
      if (!acknowledge()) return null;
      synced.current.set(id, mine);
      offlineTold.current = false;
      notify("أُرسل «" + mine.event.name + "» المحفوظ على جهازك.");
      return mine;
    }
    if (!theirs) { acknowledge(); notify("لم يعد الحدث «" + mine.event.name + "» متاحًا، فلم تُرسل تعديلاته المحفوظة على جهازك."); return null; }
    const { bundle: merged, conflicts } = base ? mergeBundles(base, mine, theirs!) : { bundle: mine, conflicts: [] };
    await storage.saveBundle(merged, theirs);
    if (!acknowledge()) return null;
    synced.current.set(id, merged);
    offlineTold.current = false;
    notify(conflicts.length ? `أُرسلت تعديلاتك المحفوظة ودُمجت مع تعديلات الآخرين. ${conflicts.length} تعارض اعتُمد فيه الأحدث، راجعه.` : "أُرسلت تعديلاتك المحفوظة على جهازك.");
    return merged;
  }, [storage, readBox, writeBox, notify]);

  /**
   * يعرض نتيجة الدمج إن لم يُكمل المستخدم التعديل في الأثناء. وإن أكمل فتعديله مبني على ما أُرسل لا على الناتج،
   * فيبقى المُرسل هو الأساس حتى يندمج الحفظ التالي مع تعديلات الآخرين بدل أن يمسحها.
   */
  const adopt = useCallback((sent: EventBundle, merged: EventBundle, own = 1) => {
    const editing = pending.current !== null || inFlight.current > own;
    synced.current.set(sent.event.id, editing ? sent : merged);
    if (!editing) setBundle((cur) => (cur?.event.id === merged.event.id ? merged : cur));
  }, []);

  const persist = useCallback(
    (b: EventBundle, failMsg = "تعذّر الحفظ") => {
      inFlight.current += 1;
      setSync("saving");
      const job = saveChain.current.then(async () => {
        try {
          // تعديلات سابقة لم تصل: تُدمج مع الخادم بدل الكتابة فوقه
          if (readBox()[b.event.id]) {
            const merged = await sendQueued(b.event.id, b);
            if (merged) adopt(b, merged);
          } else {
            // غيري عدّل الحدث نفسه منذ فتحته؟ ندمج بدل أن نمسح تعديله (الحفظ يكتب الحدث كاملًا)
            const base = storage.mode === "cloud" ? synced.current.get(b.event.id) : undefined;
            const theirs = base ? await storage.getBundle(b.event.id) : null;
            if (base && theirs && bundleChanged(base, theirs)) {
              const { bundle: merged, conflicts } = mergeBundles(base, b, theirs);
              await storage.saveBundle(merged, theirs);
              adopt(b, merged);
              notify(conflicts.length ? `عدّل غيرك هذا الحدث في نفس الوقت. دُمجت التعديلات، و${conflicts.length} تعارض اعتُمد فيه الأحدث.` : "عدّل غيرك هذا الحدث في نفس الوقت، ودُمجت تعديلاته مع تعديلاتك.");
            } else {
              await storage.saveBundle(b, theirs);
              synced.current.set(b.event.id, b);
            }
          }
          if (inFlight.current === 1 && !pending.current) setSync("saved");
        } catch (e) {
          if (storage.mode === "cloud" && isNetworkError(e, navigator.onLine)) {
            writeBox(enqueue(readBox(), b, synced.current.get(b.event.id) ?? null));
            setSync("offline");
            if (!offlineTold.current) notify("لا يوجد اتصال. حُفظ التعديل على جهازك ويُرسل تلقائيًا عند عودة الاتصال.");
            offlineTold.current = true;
          } else {
            setSync("error");
            notify(e instanceof Error ? e.message : failMsg);
          }
        } finally {
          inFlight.current -= 1;
        }
      });
      saveChain.current = job;
      return job;
    },
    [storage, notify, readBox, writeBox, sendQueued, adopt],
  );

  // عند عودة الاتصال (وعند بدء التشغيل): إرسال كل ما حُفظ على الجهاز
  useEffect(() => {
    if (!boxKey) return;
    const drain = () => {
      const ids = Object.keys(readBox());
      if (!ids.length || !navigator.onLine) return;
      saveChain.current = saveChain.current.then(async () => {
        for (const id of ids) {
          try {
            const mine = readBox()[id]?.mine;
            const merged = await sendQueued(id);
            if (merged) adopt(mine ?? merged, merged, 0);
          } catch (e) {
            if (!isNetworkError(e, navigator.onLine)) notify(e instanceof Error ? e.message : "تعذّر إرسال التعديلات المحفوظة");
            break;
          }
        }
        setSync((s) => (Object.keys(readBox()).length ? s : s === "offline" ? "saved" : s));
      });
    };
    drain();
    window.addEventListener("online", drain);
    return () => window.removeEventListener("online", drain);
  }, [boxKey, readBox, sendQueued, notify, adopt]);

  const flush = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const b = pending.current;
    pending.current = null;
    if (b) persist(b);
    await saveChain.current;
  }, [persist]);

  // حفظ قبل إغلاق الصفحة
  useEffect(() => {
    const onHide = () => void flush();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [flush]);

  const updateBundle = useCallback(
    (next: EventBundle) => {
      const b = touch(next);
      setBundle(b);
      pending.current = b;
      // بدون اتصال: نحفظ على الجهاز فورًا حتى لو أُغلقت الصفحة قبل محاولة الإرسال
      if (storage.mode === "cloud" && !navigator.onLine) writeBox(enqueue(readBox(), b, synced.current.get(b.event.id) ?? null));
      setSync("saving");
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void flush(), 500);
    },
    [flush, storage, readBox, writeBox],
  );

  // فتح الحدث فوراً من الذاكرة إن وُجد، ثم تحديثه من الخادم بهدوء
  const openSeq = useRef(0);
  async function openEvent(id: string, to?: TalkFocus, taskId?:string, invoices=false) {
    setTaskFocus(taskId);openAtInvoices(invoices);
    const seq = ++openSeq.current;
    setFocus(to ? { ...to, n: Date.now() } : null);
    const show = (b: EventBundle) => {
      setBundle(b);
      setSync("idle");
      window.history.replaceState(window.history.state, "", `?event=${id}`);
    };
    const queued = readBox()[id]?.mine ?? null;
    const cached = queued ?? storage.peekBundle?.(id) ?? null;
    // وصلت كاملة مع القائمة قبل ثوانٍ: لا نطلبها ثانية. القادم من إشعار يُطلب دائمًا، فقد يكون فيه جديد
    const recent = !!cached && !queued && !to && !taskId && isFresh(storage.bundleLoadedAt?.(id));
    if (queued) setSync("offline");
    // المعروض من الذاكرة هو أساس أي تعديل يسبق وصول نسخة الخادم، وبدونه يُحفظ فوق تعديلات الآخرين
    if (cached && !queued && !pending.current && inFlight.current === 0) synced.current.set(id, cached);
    if (cached) {
      show(cached);
      window.scrollTo(0, 0);
    }
    if (recent) return;
    try {
      const b = await storage.getBundle(id);
      if (seq !== openSeq.current) return; // فتح حدثاً آخر في الأثناء
      if (!b) {
        if (cached) setBundle(null);
        return notify("الحدث غير موجود أو لا تملك صلاحية الوصول");
      }
      // لا نستبدل ما على الشاشة إذا بدأ التعديل قبل وصول النسخة الجديدة
      if (cached && (pending.current || inFlight.current > 0)) return;
      // تعديلات محفوظة دون اتصال: ندمجها مع نسخة الخادم ونرسلها بدل عرض نسخة الخادم القديمة
      if (queued) { await persist(queued); return; }
      synced.current.set(id, b);
      show(b);
      if (!cached) window.scrollTo(0, 0);
    } catch (e) {
      if (!cached) notify(e instanceof Error ? e.message : "تعذّر فتح الحدث");
    }
  }

  // حدث مفتوح أضاف فيه غيري: يتحدث عند الرجوع للتطبيق، وكل دقيقة ما دام ظاهرًا. لا نلمس الشاشة أثناء تعديل لم يُحفظ
  const openId = bundle?.event.id;
  const shared = !!bundle && bundle.participants.length > 1;
  useEffect(() => {
    if (!openId || storage.mode !== "cloud") return;
    let live = true, last = Date.now(), busy = false;
    const refresh = async () => {
      const idle = () => live && !pending.current && inFlight.current === 0 && !readBox()[openId];
      if (busy || document.visibilityState !== "visible" || !navigator.onLine || Date.now() - last < 10_000 || !idle()) return;
      busy = true;
      last = Date.now();
      try {
        const b = await storage.getBundle(openId);
        if (!idle()) return;
        if (!b) { setBundle(null); notify("لم يعد هذا الحدث متاحًا لك."); return; }
        const seen = synced.current.get(openId);
        if (seen && !bundleChanged(seen, b)) return;
        synced.current.set(openId, b);
        setBundle((cur) => (cur?.event.id === openId ? b : cur));
      } catch { /* تحديث هادئ: المحاولة التالية تكفي */ } finally { busy = false; }
    };
    const wake = () => void refresh();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    const timer = shared ? setInterval(wake, 60_000) : undefined;
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      clearInterval(timer);
    };
  }, [openId, shared, storage, readBox, notify]);

  // الضغط على إشعار والتطبيق مفتوح: نحفظ ما بيد المستخدم ثم نفتح الحدث دون إعادة تحميل
  const openPush = useRef<(url: string) => void>(() => undefined);
  openPush.current = (url) => {
    if (new URL(url, window.location.origin).searchParams.get("open") === "points") return void flush().then(() => window.location.assign("/?open=points"));
    if (opensFeedback(url)) return void flush().then(() => window.location.assign("/?open=feedback"));
    const to = pushTarget(url);
    if (!to) return;
    if (!profile || demo) {
      if (!demo) window.history.replaceState(window.history.state, "", new URL(url).search);
      return;
    }
    void flush().then(async () => { cameFrom.current = null; if (covered) { const left = afterBack(); showArchive(null); reviewBill(null); await left; } return openEvent(to.event, to.talk ? { view: to.talk } : undefined); });
  };
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    const on = (e: MessageEvent) => {
      if (e.data?.type !== "qatta-open" || typeof e.data.url !== "string") return;
      e.ports[0]?.postMessage("ok");
      openPush.current(e.data.url);
    };
    sw.addEventListener("message", on);
    return () => sw.removeEventListener("message", on);
  }, []);

  // تجديد اشتراك الإشعارات بصمت لصاحب الحساب، وإلغاؤه إن بقي من حساب سابق على الجهاز
  useEffect(() => {
    const db = getSupabase();
    if (!uid || storage.mode !== "cloud" || !db) return;
    const t = setTimeout(() => void syncPush(db, uid, getLang()).catch(() => undefined), 3000);
    return () => clearTimeout(t);
  }, [uid, storage]);

  // الرصيد مع فتح التطبيق، وبعد كل استخدام رسالة: كم راح وكم باقي
  useEffect(() => {
    if (!uid || storage.mode !== "cloud") return forgetPoints();
    void loadPoints().catch(() => undefined);
    return onSpent(notify);
  }, [uid, storage, notify]);

  // محاولة إنشاء لم يصل ردّها: إعادتها بنفس المعرّف حتى لا يُنشأ مرتين ولا يُخصم مرتين
  const retry = useRef<{ key: string; b: EventBundle } | null>(null);
  // الحدث الجديد يظهر مباشرة، والحفظ يكمل بالخلفية. وإذا كان ينخصم من نقاطه ننتظر الحفظ أولًا
  const createEvent = async (input: NewEventInput): Promise<boolean> => {
    if (!profile) return false;
    const pay = demo || storage.mode !== "cloud" ? "free" : await canSpend(creationKind(input.type));
    if (!pay) return false;
    const key = profile.id + JSON.stringify(input);
    const b = retry.current?.key === key ? retry.current.b : createEventBundle(profile, input);
    if (pay === "paid") {
      retry.current = { key, b };
      try {
        await storage.saveBundle(b);
      } catch (e) {
        notify(isNetworkError(e, navigator.onLine) ? "الإنشاء يحتاج اتصال بالإنترنت. جرّب مرة ثانية." : e instanceof Error ? e.message : "تعذّر إنشاء الحدث");
        return false;
      }
      retry.current = null;
      synced.current.set(b.event.id, b);
      void tellSpent();
    }
    if (demo) sessionStorage.setItem("qatta-created:" + b.event.id, profile.id);
    noteEvent(b, profile);
    setBundle(b);
    window.history.replaceState(window.history.state, "", `?event=${b.event.id}`);
    window.scrollTo(0, 0);
    if (pay === "free") void persist(b, "تعذّر إنشاء الحدث");
    return true;
  };

  // الرجوع للقائمة فوراً، والحفظ الأخير وتحديث القائمة يكملون بالخلفية
  const closeEvent = () => {
    receive(null);const saved = flush();
    // الأرقام الجديدة تظهر في القائمة مع الرجوع، لا بعد تحميلها من جديد
    if (bundle && profile) noteEvent(bundle, profile);
    const id = bundle?.event.id;
    setBundle(null);
    window.history.replaceState(window.history.state, "", window.location.pathname);
    void saved.then(() => {
      if (!profile || listFor.current !== profile.id) return;
      // القائمة وصلت قبل ثوانٍ: يكفي ملخص الحدث بعد الحفظ (قد تندمج معه تعديلات الآخرين)
      const latest = id ? storage.peekBundle?.(id) : null;
      if (storage.mode === "cloud" && isFresh(listAt.current)) {
        if (latest && !readBox()[latest.event.id]) noteEvent(latest, profile);
        return;
      }
      return refreshEvents(profile);
    });
  };

  // زر الرجوع في الجوال وهو داخل حدث: يرجع للقائمة بدل ما يطلع من التطبيق
  const closeRef = useRef(closeEvent);
  closeRef.current = closeEvent;
  const eventBack = useRef<(() => void) | null>(null);
  const inEvent = !!bundle;
  useEffect(() => {
    if (!inEvent) return;
    eventBack.current = pushBack(() => { eventBack.current = null; closeRef.current(); }, true);
    return () => { const r = eventBack.current; eventBack.current = null; r?.(); };
  }, [inEvent]);

  const deleteEvent = async () => {
    if (!bundle) return;
    pending.current = null;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    await saveChain.current;
    try {
      await storage.deleteEvent(bundle.event.id);
      setEvents((xs) => xs.filter((e) => e.id !== bundle.event.id));
      setBundle(null);
      window.history.replaceState(window.history.state, "", window.location.pathname);
      notify("حُذف الحدث");
      if (profile) refreshEvents(profile);
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذّر الحذف");
    }
  };

  // إرجاع ما أُخفي قديمًا، والحذف من الصفحة الرئيسية
  const restoreEvent = async (id: string) => {
    try {
      await storage.setArchived(id, false);
      setEvents((xs) => xs.map((e) => (e.id === id ? { ...e, archivedAt: null } : e)));
      if (profile && !isFresh(listAt.current)) void refreshEvents(profile);
      notify("رجع إلى الحالية");
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذّر التعديل");
    }
  };
  const deleteFromList = async (id: string) => {
    try {
      await storage.deleteEvent(id);
      setEvents((xs) => xs.filter((e) => e.id !== id));
      if (profile && !isFresh(listAt.current)) void refreshEvents(profile);
      notify("حُذف نهائياً");
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذّر الحذف");
    }
  };

  const draftKey = "qatta-demo-signup-draft";
  const [importing, setImporting] = useState(false);
  const [revision, redrawDraft] = useState(0);
  const ownerKey = draftKey + ":owner";
  function draftsFor(account: Profile) {
    try {
      if (sessionStorage.getItem(ownerKey) !== account.id) return [];
      const db: DemoDb = JSON.parse(sessionStorage.getItem(draftKey) || "null");
      return Object.values(db.bundles).filter(b => sessionStorage.getItem("qatta-created:" + b.event.id) === db.currentProfileId);
    } catch { return []; }
  }
  async function importDraft(account: Profile, id: string) {
    if (importing || !draftsFor(account).some(b => b.event.id === id)) return;
    setImporting(true);
    try {
      const db: DemoDb = JSON.parse(sessionStorage.getItem(draftKey)!);
      const copy = signupBundle(db, id, account, shareToken());
      if (!copy || (storage.otp && await storage.otp.needsVerify())) {
        notify("تحقق من الحساب وبيانات التجربة قبل النقل.");
        return;
      }
      if (!(await storage.getBundle(copy.event.id)) && !(await canSpend(creationKind(copy.event.type), true))) return;
      if (!(await transferBundle(storage, copy))) {
        notify("يوجد حدث بنفس المعرّف. لم نستبدل بياناته.");
        return;
      }
      void tellSpent();
      sessionStorage.removeItem("qatta-created:" + id);
      if (!draftsFor(account).length) {
        sessionStorage.removeItem(draftKey);
        sessionStorage.removeItem(ownerKey);
      }
      redrawDraft(n => n + 1);
      await refreshEvents(account);
      notify("تم نقل الحدث إلى حسابك.");
    } catch { notify("لم يكتمل النقل. بياناتك محفوظة في هذا التبويب، فاضغط زر النقل مرة ثانية لإكماله."); }
    finally { setImporting(false); }
  }
  const enterDemo = () => {
    const draft = sessionStorage.getItem(draftKey);
    if (draft && !sessionStorage.getItem(ownerKey) && !localStorage.getItem(DEMO_KEY)) {
      localStorage.setItem(DEMO_KEY, draft);
      sessionStorage.removeItem(draftKey);
    }
    window.sessionStorage.setItem("qatta-demo", "1");
    setDashboardSection("pulse");
    showSplash();
    setBooting(true);
    setStorage(getDemoStorage());
  };

  const leaveDemo = async (next: "signin" | "signup") => {
    await flush();
    if (next === "signup") {
      try {
        const raw = localStorage.getItem(DEMO_KEY);
        if (!raw || sessionStorage.getItem(draftKey)) {
          notify("تعذر حفظ التجربة مؤقتًا. بقيت بياناتك هنا.");
          return;
        }
        sessionStorage.setItem(draftKey, raw);
      } catch {
        notify("لا توجد مساحة لحفظ التجربة مؤقتًا. بقيت بياناتك هنا.");
        return;
      }
    }
    window.sessionStorage.removeItem("qatta-demo");
    setDemoBills(false);
    exitDemo();
    setLoginMode(next);
    listFor.current = null;
    setListState("empty");
    showArchive(null);receive(null);setProfile(null);
    clearWidget(t("افتح حسبة لعرض ميزانيتك"), t("قطة سريعة"), t("امسح رمز"), getLang() !== "en");
    setEvents([]);
    setBundle(null);
    window.history.replaceState(window.history.state, "", "/");
    setStorage(getStorage());
  };

  const signOut = async () => {
    if (demo) return leaveDemo("signin");
    await flush();
    await storage.signOut();
    forgetUnlock();
    clearPlanSnapshot();
    clearEventsSnapshot();
    listFor.current = null;
    setListState("empty");
    showArchive(null);receive(null);setProfile(null);
    setEvents([]);
    setBundle(null);
  };

  // حساب جديد لم يؤكد رقمه برسالة: نطلب التأكيد قبل اللوحة
  const [verifyPhone, setVerifyPhone] = useState(false);
  // أول دخول برسالة لحساب قديم بالرمز السري: يختار صاحبه رمزًا جديدًا أو يبقي القديم
  const [pinChoice, setPinChoice] = useState(false);
  useEffect(() => {
    setVerifyPhone(false);
    setPinChoice(false);
    if (!profile || demo || !storage.otp || !smsLoginEnabled()) return;
    let live = true;
    storage.otp.needsVerify().then((v) => live && setVerifyPhone(v)).catch(() => undefined);
    storage.otp.needsPinChoice().then((v) => live && setPinChoice(v)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [profile, demo, storage]);

  // شاشة الدخول جزء من HTML الأول. ENTRY_BOOT يقرر قبل الرسم: هي أو شاشة الانتظار (انظر lib/boot)
  // أثناء التشغيل نمرر التخزين الأساسي حتى يطابق المتصفح ما جهّزه الخادم
  if (booting || !profile) return <>
    {booting && <div className="boot-splash hero-bg grid min-h-dvh place-items-center">
      <BrandMark size={56} className="animate-pulse rounded-2xl" />
    </div>}
    <div className={booting ? "boot-login" : undefined}><PhoneLogin key={loginMode} initialMode={loginMode} storage={booting ? getStorage() : storage} onSignedIn={setProfile} onRegistered={account => {
    if (loginMode === "signup" && sessionStorage.getItem(draftKey) && !sessionStorage.getItem(ownerKey)) {
      sessionStorage.setItem(ownerKey, account.id);
      if (!draftsFor(account).length) {
        sessionStorage.removeItem(ownerKey);
        sessionStorage.removeItem(draftKey);
      }
    }
    setProfile(account);
  }} onDemo={enterDemo} /></div>
  </>;
  if (verifyPhone && storage.otp) return <VerifyPhone otp={storage.otp} profile={profile} onVerified={() => { setVerifyPhone(false); void claimGift(); }} onSignOut={() => void signOut()} />;
  if (pinChoice && storage.otp) return <FirstSmsEntry otp={storage.otp} onDone={() => setPinChoice(false)} />;

  return (
    <>
      {!demo && !bundle && draftsFor(profile).map(b => (
        <div key={b.event.id + revision} className="p-3 text-center">
          <button type="button" disabled={importing} className="min-h-11 rounded-xl bg-teal-700 px-4 text-white"
            onClick={() => void importDraft(profile, b.event.id)}>نقل «{b.event.name}» مع بيانات المشاركين إلى حسابي</button>
          <p>المسودة مؤقتة حتى إغلاق التبويب. لا تُنقل التعديلات على الأمثلة الجاهزة.</p>
        </div>
      ))}
      {demo && (
        <div role="status" className="sticky top-0 z-40 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-saffron-100 px-4 py-2 text-center text-sm text-saffron-800" style={{ paddingTop: "max(env(safe-area-inset-top), 0.5rem)" }}>
          <span>يمكنك نقل الأحداث الجديدة بعد التسجيل في هذا التبويب فقط. التعديلات على الأمثلة لا تنتقل. الخروج يمسح التجربة.</span>
          <button type="button" className="min-h-11 rounded-full bg-teal-700 px-4 font-semibold text-white" onClick={() => leaveDemo("signup")}>أنشئ حسابًا</button>
          <button type="button" className="min-h-11 px-2 font-semibold underline" onClick={() => leaveDemo("signin")}>خروج من التجربة</button>
        </div>
      )}
      {review&&<DestinationReview {...review} attach={storage.mode==="cloud"&&!demo?async(id,marker)=>{
        // البنود محفوظة أصلًا، فتعذّر رفع الأصل لا يلغيها
        try{await (await import("@/lib/projectInvoiceStore")).attachInvoice(id,marker,review.bill,review.file!,{warranty:!review.personal})}
        catch{notify("حُفظت البنود، ولم يُرفع أصل الفاتورة. أرفقه من «الفواتير» داخل المشروع.")}
      }:undefined} close={()=>{reviewBill(null);void refreshEvents(profile);window.scrollTo(0,0)}} save={async b=>{
        const before=review.group.find(x=>x.event.id===b.event.id);
        const latest=await storage.getBundle(b.event.id);
        if(!latest||latest.event.archivedAt||JSON.stringify(latest.items.map(x=>[x.id,x.updatedAt]).sort())!==JSON.stringify(before?.items.map(x=>[x.id,x.updatedAt]).sort())||!before||latest.event.baseCurrency!==before.event.baseCurrency||JSON.stringify(latest.event.months)!==JSON.stringify(before.event.months))throw Error("تغيّرت بيانات الوجهة. ألغِ المراجعة وأعد فتحها.");
        const additions=b.items.slice(before.items.length);
        if(additions.some(i=>i.phaseId&&!latest.event.phases?.some(p=>p.id===i.phaseId)))throw Error("تغيّرت مراحل المشروع. أعد فتح المراجعة.");
        if(additions.some(i=>i.paidByParticipantId&&!latest.participants.some(p=>p.id===i.paidByParticipantId)))throw Error("تغيّر المشاركون. راجع الدافع.");
        const updated=touch({...latest,items:[...latest.items,...additions]});
        await storage.saveBundle(updated, latest);
        synced.current.set(b.event.id,updated);
        if(bundle?.event.id===b.event.id)setBundle(updated);
        // شاشة الفواتير تقرر: تفتح الفاتورة التالية لو باقي ملفات، وإلا تقفل
        if(b.event.id===review.group.at(-1)?.event.id)window.dispatchEvent(new CustomEvent("bills-sent",{detail:{id:b.event.id,name:b.event.name}}));
        notify("حُفظت البنود في "+b.event.name);
      }}/>}
      {demo && <Sheet open={demoBills} onClose={() => setDemoBills(false)} title="فواتيري">
        <DemoPreview kind="bills" />
      </Sheet>}
      {archive&&<div hidden={!!review}><Bills key={profile.id} owner={profile.id} close={()=>showArchive(null)} openEvent={(id,bills)=>void openEvent(id,undefined,undefined,bills)} events={events} current={bundle?.event.id} initialFiles={archive.files} long={archive.long} seed={archive.seed} syncLabel={storage.mode==="cloud"?syncLabel||"جارٍ التحقق من المزامنة…":"محفوظ على هذا الجهاز فقط"} send={async(ids,bill,file,personal)=>{
        await flush();
        const group=await Promise.all(ids.map(async id=>{
        const b=await storage.getBundle(id);
        if(b&&isMonthly(b)&&b.event.months?.find(m=>m.key===latestMonthKey(b))?.status==="closed")throw Error("مغلق");
        if(!b||b.event.archivedAt)throw Error("غير متاح");
        const member=b.participants.find(p=>p.profileId===profile.id||!!profile.phoneNormalized&&p.phoneNormalized===profile.phoneNormalized);
        if((b.event.ownerId!==profile.id&&member?.access==="view")||(b.event.type==="project"&&!canLead(myRole(b,profile))))throw Error("غير مسموح");
        return b;
        }));
        reviewBill({group,bill,file,personal});window.scrollTo(0,0);
      }}/></div>}
      {bundle ? (
        <div hidden={covered}><EventWorkspace taskFocus={taskFocus} startAtInvoices={atInvoices} onTaskSaved={(task,deleted)=>{
          const patch=(b:EventBundle)=>{
            if(b.event.id!==task.eventId)return b;
            const tasks=b.tasks??[];
            return {...b,tasks:deleted?tasks.filter(t=>t.id!==task.id):tasks.some(t=>t.id===task.id)?tasks.map(t=>t.id===task.id?task:t):[...tasks,task]};
          };
          if(pending.current)pending.current=patch(pending.current);
          setBundle(b=>b?patch(b):b);
        }} openBills={openBills} incoming={incoming?.id===bundle.event.id?incoming.bill:undefined} clearIncoming={()=>receive(null)}
          key={bundle.event.id}
          bundle={bundle}
          focus={focus}
          profile={profile}
          storage={storage}
          syncState={sync}
          onChange={updateBundle}
          onBack={closeEvent}
          onDelete={deleteEvent}
          notify={notify}
        /></div>
      ) : archive ? null : (
        <EventsDashboard openBills={()=>openBills()} openProjectBills={(id)=>void openEvent(id,undefined,undefined,true)}
          profile={profile}
          section={dashboardSection}
          onSectionChange={(s) => {
            setDashboardSection(s);
            window.localStorage.setItem("qatta-section", s);
          }}
          home={demo ? <DemoPreview kind="home" /> : <PlanHome profile={profile} events={events} storage={storage} notify={notify} />}
          projectsTop={<MyTasks profile={profile} storage={storage} onOpen={(id,taskId)=>void openEvent(id,undefined,taskId)} reloadKey={events} />}
          events={events}
          loadBundle={(id) => storage.getBundle(id)}
          loading={listState === "empty"}
          failed={listState === "failed"}
          updating={listState === "saved" ? "now" : listState === "stale" ? "failed" : undefined}
          onRetry={() => void refreshEvents(profile)}
          mode={storage.mode}
          onOpen={openEvent}
          onRestore={restoreEvent}
          onDeleteEvent={deleteFromList}
          onDuplicate={async (id,name)=>{
            try{
              await flush();
              const source=await storage.getBundle(id);
              if(!source)throw Error("تعذر فتح الحدث الأصلي");
              const copy=copyEventPlan(profile,source,name);
              if(!demo&&!(await canSpend(creationKind(copy.event.type),true)))return;
              await storage.saveBundle(copy);
              void tellSpent();
              noteEvent(copy,profile);
              setTaskFocus(undefined);openAtInvoices(false);setBundle(copy);
              window.history.replaceState(window.history.state,"","?event="+copy.event.id);
              window.scrollTo(0,0);
              notify("نُسخت الخطة فقط. راجع التواريخ وأسعار الصرف قبل الاستخدام.");
            }catch(e){notify(e instanceof Error?e.message:"تعذّر نسخ الخطة")}
          }}
          onCreate={createEvent}
          onSignOut={signOut}
          isAdmin={isAdmin}
          onChangePassword={(cur, next) => storage.changePassword(cur, next)}
          otp={storage.otp}
          recovery={storage.recovery}
          onPasswordChanged={() => notify("تم تغيير الرمز السري")}
          onDeleteAccount={storage.mode === "cloud" && storage.deleteAccount ? async () => {
            await storage.deleteAccount!();
            clearPlanSnapshot();clearEventsSnapshot();listFor.current=null;setListState("empty");
            showArchive(null);receive(null);setProfile(null);setEvents([]);setBundle(null);
            notify("حُذف حسابك. شكرًا لاستخدامك حسبة.");
          } : undefined}
          onExport={async () => {
            await flush();
            const bundles = (await Promise.all(events.map((e) => storage.getBundle(e.id)))).filter((b): b is EventBundle => !!b);
            const data = { app: "حسبة", version: 1, exportedAt: new Date().toISOString(), profile: { displayName: profile.displayName, phone: profile.phoneNormalized }, events: bundles };
            const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = `hasba-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
          }}
          onRename={async (name) => {
            setProfile(await storage.updateDisplayName(name));
            notify("تم حفظ الاسم");
          }}
        />
      )}
      {toast}
    </>
  );
}
