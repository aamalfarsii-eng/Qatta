"use client";
// لصاحب الحدث وحده: تنبيه أسبوعي باللي ما دفعوا، في يوم وساعة يختارهما. لا يصل شيء للمشاركين.
import { useEffect, useState } from "react";
import { ask, tell } from "@/lib/dialog";
import { getLang } from "@/lib/i18n";
import { enablePush, pushState, type PushState } from "@/lib/push";
import { weeklyReminder, type Weekly } from "@/lib/reminders";
import { getSupabase } from "@/lib/supabase";
import { Icon } from "../Icon";
import { Button, Field, Sheet } from "../ui";

const DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const HOURS: [number, string][] = [[9, "9 الصباح"], [12, "12 الظهر"], [16, "4 العصر"], [18, "6 المغرب"], [20, "8 المساء"], [22, "10 الليل"]];
const hourName = (h: number) => HOURS.find((x) => x[0] === h)?.[1] ?? `${h}:00`;
const FAILED = "تعذّر الاتصال. حاول مرة ثانية.";
const field = "h-11 w-full rounded-xl border border-sand-200 bg-surface px-3";

export function WeeklyReminder({ eventId, offer }: { eventId: string; /** فيه أحد عليه مبلغ، فنعرض التفعيل */ offer: boolean }) {
  const [now, setNow] = useState<Weekly | null | undefined>(undefined);
  const [draft, setDraft] = useState<Weekly | null>(null);
  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    weeklyReminder(eventId, "get").then((w) => { if (live) setNow(w); }, () => {});
    pushState().then((p) => { if (live) setPush(p); }, () => {});
    return () => { live = false; };
  }, [eventId]);

  if (now === undefined || (!now && !offer)) return null;

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    const w = await weeklyReminder(eventId, "set", draft).catch(() => undefined);
    setBusy(false);
    if (!w) return void tell(FAILED);
    setNow(w);
    setDraft(null);
  };
  const stop = async () => {
    if (!(await ask("إيقاف التنبيه الأسبوعي؟"))) return;
    setBusy(true);
    const w = await weeklyReminder(eventId, "off").catch(() => undefined);
    setBusy(false);
    if (w === undefined) return void tell(FAILED);
    setNow(null);
  };
  const enable = async () => {
    const db = getSupabase();
    if (!db) return;
    setBusy(true);
    try { setPush(await enablePush(db, getLang())); } catch { void tell(FAILED); } finally { setBusy(false); }
  };

  return (
    <div className="mb-2 rounded-xl bg-surface/70 p-2">
      {now ? (
        <div className="flex flex-wrap items-center gap-x-2 ps-2 text-sm">
          <Icon name="bell" size={16} />
          <span className="min-w-0 flex-1">{`ننبّهك كل ${DAYS[now.weekday]}، ${hourName(now.hour)}`}</span>
          <Button variant="ghost" className="min-h-11 px-2" disabled={busy} onClick={() => setDraft(now)}>تعديل</Button>
          <Button variant="ghost" className="min-h-11 px-2" disabled={busy} onClick={() => void stop()}>إيقاف</Button>
        </div>
      ) : (
        <Button variant="ghost" className="min-h-11 w-full" onClick={() => setDraft({ weekday: 4, hour: 20 })}><Icon name="bell" size={16} /> نبّهني كل أسبوع باللي ما دفعوا</Button>
      )}
      {now && push === "off" && <Button variant="secondary" className="mt-1 min-h-11 w-full" disabled={busy} onClick={() => void enable()}>فعّل إشعارات هذا الجهاز عشان يوصلك</Button>}
      {now && (push === "denied" || push === "unsupported") && <p className="px-2 pb-1 text-xs text-ink-500">الإشعارات مقفلة على هذا الجهاز. تلقى التنبيه في جرس حسبة.</p>}
      <Sheet open={!!draft} onClose={() => setDraft(null)} title="تنبيه أسبوعي لك">
        {draft && (
          <div className="space-y-4">
            <p className="text-sm text-ink-700">يوصلك أنت تنبيه بعدد اللي ما دفعوا، وتضغطه وتطلع لك رسائلهم جاهزة ترسلها من واتسابك. ويوقف لحاله إذا الكل دفع.</p>
            <Field label="يوم التنبيه">
              <select className={field} value={draft.weekday} onChange={(e) => setDraft({ ...draft, weekday: Number(e.target.value) })}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
            </Field>
            <Field label="ساعة التنبيه">
              <select className={field} value={draft.hour} onChange={(e) => setDraft({ ...draft, hour: Number(e.target.value) })}>{HOURS.map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select>
            </Field>
            <Button size="lg" className="w-full" disabled={busy} onClick={() => void save()}>حفظ الموعد</Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
