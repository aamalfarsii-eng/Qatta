"use client";

// التطبيق الرئيسي: تسجيل الدخول برقم الجوال ← لوحة الأحداث ← مساحة عمل الحدث
// الحفظ تلقائي (مع تأخير بسيط) عبر طبقة التخزين الموحدة (Supabase أو محلي).

import { BrandMark } from "@/components/brand/BrandMark";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EventBundle, EventSummary, Profile } from "@/types/budget";
import { PhoneLogin } from "@/components/auth/PhoneLogin";
import { EventsDashboard, type DashboardSection } from "@/components/events/EventsDashboard";
import { PlanHome } from "@/components/plan/PlanHome";
import { MyTasks } from "@/components/projects/MyTasks";
import { EventWorkspace } from "@/components/events/EventWorkspace";
import { useToast } from "@/components/ui";
import { createEventBundle, touch, type NewEventInput } from "@/lib/factory";
import { getStorage, summarize } from "@/lib/storage";

type SyncState = "idle" | "saving" | "saved" | "error";

export default function Home() {
  const storage = useMemo(() => getStorage(), []);
  const [dashboardSection, setDashboardSection] = useState<DashboardSection>(() => {
    if (typeof window === "undefined") return "events";
    const s = window.localStorage.getItem("qatta-section");
    return s === "projects" || s === "home" ? s : "events";
  });
  const [booting, setBooting] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [bundle, setBundle] = useState<EventBundle | null>(null);
  const [sync, setSync] = useState<SyncState>("idle");
  const [isAdmin, setIsAdmin] = useState(false);
  const [toast, notify] = useToast();

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<EventBundle | null>(null);

  // بدء التشغيل: استعادة الجلسة (العنوان الحقيقي يظهر فقط بعد تجاوز بوابة الوصول)
  useEffect(() => {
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
      setLoadingEvents(true);
      try {
        setEvents(await storage.listEvents(p));
      } catch (e) {
        notify(e instanceof Error ? e.message : "تعذّر تحميل الأحداث");
      } finally {
        setLoadingEvents(false);
      }
    },
    [storage, notify],
  );

  useEffect(() => {
    if (profile) refreshEvents(profile);
  }, [profile, refreshEvents]);

  useEffect(() => {
    if (!profile) return setIsAdmin(false);
    storage.isAdmin().then(setIsAdmin).catch(() => setIsAdmin(false));
  }, [profile, storage]);

  // فتح حدث من الرابط ?event=ID (مفيد لروابط التطبيق العميقة)
  useEffect(() => {
    if (!profile) return;
    const id = new URLSearchParams(window.location.search).get("event");
    if (id) openEvent(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  const flush = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const b = pending.current;
    if (!b) return;
    pending.current = null;
    setSync("saving");
    try {
      await storage.saveBundle(b);
      setSync("saved");
    } catch (e) {
      setSync("error");
      notify(e instanceof Error ? e.message : "تعذّر الحفظ");
    }
  }, [storage, notify]);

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
      setSync("saving");
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void flush(), 500);
    },
    [flush],
  );

  async function openEvent(id: string) {
    try {
      const b = await storage.getBundle(id);
      if (!b) return notify("الحدث غير موجود أو لا تملك صلاحية الوصول");
      setBundle(b);
      setSync("idle");
      window.history.replaceState(null, "", `?event=${id}`);
      window.scrollTo(0, 0);
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذّر فتح الحدث");
    }
  }

  const createEvent = async (input: NewEventInput) => {
    if (!profile) return;
    const b = createEventBundle(profile, input);
    setSync("saving");
    try {
      await storage.saveBundle(b);
      setSync("saved");
      setEvents((xs) => [summarize(b, profile), ...xs]);
      setBundle(b);
      window.history.replaceState(null, "", `?event=${b.event.id}`);
    } catch (e) {
      setSync("error");
      notify(e instanceof Error ? e.message : "تعذّر إنشاء الحدث");
    }
  };

  const closeEvent = async () => {
    await flush();
    setBundle(null);
    window.history.replaceState(null, "", window.location.pathname);
    if (profile) refreshEvents(profile);
  };

  const deleteEvent = async () => {
    if (!bundle) return;
    pending.current = null;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    try {
      await storage.deleteEvent(bundle.event.id);
      setBundle(null);
      window.history.replaceState(null, "", window.location.pathname);
      notify("حُذف الحدث");
      if (profile) refreshEvents(profile);
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذّر الحذف");
    }
  };

  // الأرشيف والحذف من الصفحة الرئيسية
  const archiveEvent = async (id: string, archived: boolean) => {
    try {
      await storage.setArchived(id, archived);
      setEvents((xs) => xs.map((e) => (e.id === id ? { ...e, archivedAt: archived ? new Date().toISOString() : null } : e)));
      notify(archived ? "انتقل للأرشيف" : "رجع من الأرشيف");
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذّر التعديل");
    }
  };
  const deleteFromList = async (id: string) => {
    try {
      await storage.deleteEvent(id);
      setEvents((xs) => xs.filter((e) => e.id !== id));
      notify("حُذف نهائياً");
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذّر الحذف");
    }
  };

  const signOut = async () => {
    await flush();
    await storage.signOut();
    setProfile(null);
    setEvents([]);
    setBundle(null);
  };

  if (booting) {
    return (
      <div className="hero-bg grid min-h-dvh place-items-center">
        <BrandMark size={56} className="animate-pulse rounded-2xl" />
      </div>
    );
  }

  if (!profile) return <PhoneLogin storage={storage} onSignedIn={setProfile} />;

  return (
    <>
      {bundle ? (
        <EventWorkspace
          bundle={bundle}
          profile={profile}
          storage={storage}
          syncState={sync}
          onChange={updateBundle}
          onBack={closeEvent}
          onDelete={deleteEvent}
          notify={notify}
        />
      ) : (
        <EventsDashboard
          profile={profile}
          section={dashboardSection}
          onSectionChange={(s) => {
            setDashboardSection(s);
            window.localStorage.setItem("qatta-section", s);
          }}
          home={<PlanHome profile={profile} events={events} storage={storage} notify={notify} />}
          projectsTop={<MyTasks profile={profile} storage={storage} onOpen={openEvent} reloadKey={events} />}
          events={events}
          loading={loadingEvents}
          mode={storage.mode}
          onOpen={openEvent}
          onArchive={archiveEvent}
          onDeleteEvent={deleteFromList}
          onCreate={createEvent}
          onSignOut={signOut}
          isAdmin={isAdmin}
          onChangePassword={(cur, next) => storage.changePassword(cur, next)}
          onPasswordChanged={() => notify("تم تغيير الرمز السري")}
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
