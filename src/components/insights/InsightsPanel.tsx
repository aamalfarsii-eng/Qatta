"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { EventBundle, EventSummary, Profile } from "@/types/budget";
import { getPlanStore } from "@/lib/planStorage";
import { getSupabase } from "@/lib/supabase";
import { canSpend, tellSpent } from "@/lib/points";
import { PointsCost } from "../points/Points";
import { langHeaders } from "@/lib/i18n";
import { formatDate } from "@/lib/format";
import { localDay } from "@/lib/bills";
import { buildDigest, hasData, homeDigest, pickEvents, toResult, type InsightDigest, type InsightResult, type InsightTone } from "@/lib/insights";
import { Button, Card, cx } from "../ui";
import { Icon, type IconName } from "../Icon";
import { MascotLoader } from "../art/Mascot";

const TONE: Record<InsightTone, { icon: IconName; cls: string; label: string }> = {
  good: { icon: "tick", cls: "bg-teal-50 text-teal-800", label: "ماشي صح" },
  warn: { icon: "alert", cls: "bg-saffron-100 text-saffron-800", label: "انتبه" },
  tip: { icon: "bulb", cls: "bg-sand-100 text-ink-900", label: "اقتراح" },
};

type Saved = { at: string; result: InsightResult };
const keyOf = (id: string) => "qatta-insights:" + id;

function readSaved(id: string): Saved | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(keyOf(id)) || "null");
    const result = toResult(raw?.result);
    return result && typeof raw.at === "string" ? { at: raw.at, result } : null;
  } catch {
    return null;
  }
}

/** يقرأ فواتير الأرشيف المحلي إن وُجد (لا يُنشئه) */
async function readBills(owner: string): Promise<{ date: string; amount: string; currency: string }[]> {
  if (typeof indexedDB === "undefined" || window.sessionStorage.getItem("qatta-demo") === "1") return [];
  const name = "hasba-bills-v1:" + owner;
  if (typeof indexedDB.databases === "function" && !(await indexedDB.databases()).some((d) => d.name === name)) return [];
  const bills = await import("@/lib/bills");
  const db = await bills.openArchive(owner);
  try {
    return (await bills.list(db)).map((b) => ({ date: b.date, amount: b.amount, currency: b.currency }));
  } finally {
    db.close();
  }
}

type Source = { profile: Profile; events: EventSummary[]; loadBundle: (id: string) => Promise<EventBundle | null>; withHome: boolean };

async function collect({ profile, events, loadBundle, withHome }: Source): Promise<InsightDigest> {
  const today = localDay();
  const picked = pickEvents(events);
  const bundles: EventBundle[] = [];
  for (let i = 0; i < picked.length; i += 4) {
    const part = await Promise.all(picked.slice(i, i + 4).map((e) => loadBundle(e.id).catch(() => null)));
    for (const b of part) if (b) bundles.push(b);
  }
  let home: ReturnType<typeof homeDigest> | null = null;
  if (withHome) try {
    const plans = getPlanStore();
    const first = (await plans.listHouseholds(profile))[0];
    const plan = first ? await plans.loadPlan(first.id) : null;
    if (plan) home = homeDigest(plan, today);
  } catch { /* مصروف البيت اختياري في التحليل */ }
  const bills = await readBills(profile.id).catch(() => []);
  return buildDigest({ today, bundles, home, bills });
}

export function InsightsPanel({ profile, cloud, events, loadBundle }: { profile: Profile; cloud: boolean; events: EventSummary[]; loadBundle: (id: string) => Promise<EventBundle | null> }) {
  const [digest, setDigest] = useState<InsightDigest | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Saved | null>(null);
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    setSaved(readSaved(profile.id));
    let live = true;
    const demo = window.sessionStorage.getItem("qatta-demo") === "1";
    collect({ profile, events, loadBundle, withHome: !demo })
      .then((d) => live && setDigest(d))
      .catch(() => live && setError("تعذّر تجهيز الملخص. تحقق من الاتصال وأعد المحاولة."))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
      active.current?.abort();
    };
    // تُجمع الأرقام مرة عند فتح الصفحة
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.id]);

  async function analyze() {
    if (!digest || busy || !(await canSpend("insights", true))) return;
    const ctl = new AbortController();
    active.current = ctl;
    const timer = setTimeout(() => ctl.abort(), 60000);
    setBusy(true);
    setError("");
    try {
      const token = (await getSupabase()?.auth.getSession())?.data.session?.access_token;
      if (!token) return setError("التحليل الذكي يحتاج تسجيل الدخول بحسابك.");
      const res = await fetch("/api/insights", { method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, ...langHeaders() }, body: JSON.stringify(digest) });
      const data = await res.json().catch(() => null);
      const result = res.ok ? toResult(data) : null;
      if (result) {
        const next = { at: new Date().toISOString(), result };
        setSaved(next);
        try {
          window.localStorage.setItem(keyOf(profile.id), JSON.stringify(next));
        } catch { /* التخزين قد يكون ممتلئًا: يكفي العرض */ }
      } else {
        setError(res.status === 402 ? String(data?.error ?? "") : res.status === 429 ? "وصلت الحد اليومي (5 تحليلات). جرّب بكرة." : res.status === 401 ? "أعد تسجيل الدخول ثم جرّب." : res.status === 413 ? "البيانات كثيرة على التحليل. احذف ما لا تحتاجه من الأحداث القديمة ثم جرّب." : "تعذّر التحليل الآن. جرّب بعد شوي.");
      }
    } catch {
      setError(ctl.signal.aborted ? "انتهت مهلة التحليل. جرّب مرة ثانية." : "تعذّر الاتصال. تحقق من الإنترنت.");
    } finally {
      clearTimeout(timer);
      if (active.current === ctl) setBusy(false);
      void tellSpent();
    }
  }

  const counts = digest && { events: digest.events.length, months: digest.home?.months.length ?? 0, bills: digest.bills.reduce((s, m) => s + m.count, 0) };

  return (
    <div className="space-y-3">
      <Card className="space-y-3 p-4">
        <p className="text-sm leading-relaxed text-ink-700">يقارن بين رحلاتك ومشاريعك ومصروف بيتك وفواتيرك، ويطلع لك وين تتجاوز عادةً ووين ماشي صح، مع اقتراحات عملية.</p>
        {loading ? (
          <MascotLoader compact label="أجمع أرقامك…" />
        ) : counts ? (
          <ul className="grid grid-cols-3 gap-2 text-center">
            {([[counts.events, "حدث ومشروع"], [counts.months, "شهر من مصروف البيت"], [counts.bills, "فاتورة"]] as const).map(([n, label]) => (
              <li key={label} className="rounded-xl bg-sand-100 px-2 py-2">
                <b className="num block text-lg text-ink-900">{n}</b>
                <span className="block text-xs text-ink-700">{label}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="text-xs leading-relaxed text-ink-500">يُرسل للذكاء الاصطناعي ملخص أرقام وأسماء الأحداث والتصنيفات فقط، بلا أسماء أشخاص أو أرقام جوالات أو أسماء محلات.</p>
        {!cloud ? (
          <p className="rounded-xl bg-sand-100 px-3 py-2 text-sm">التحليل الذكي متاح بالحساب السحابي.</p>
        ) : digest && !hasData(digest) ? (
          <p className="rounded-xl bg-sand-100 px-3 py-2 text-sm">ما فيه أرقام كافية بعد. سجّل مصاريف في حدث أو في مصروف البيت ثم ارجع هنا.</p>
        ) : (
          <Button className="w-full" disabled={busy || loading || !digest} onClick={analyze}>
            <Icon name="spark" size={16} /> {busy ? "جارٍ التحليل…" : saved ? "حلّل من جديد" : "حلّل مصاريفي"} <PointsCost kind="insights" />
          </Button>
        )}
        {error && <p role="alert" className="text-sm font-semibold text-over-600">{error}</p>}
      </Card>
      {busy && <MascotLoader compact label="أقارن بين حساباتك…" />}
      {saved && !busy && (
        <section aria-label="نتيجة التحليل" className="space-y-2">
          <div className="hero-bg rounded-[20px] p-4 text-white">
            <p className="text-xs text-teal-100"><Icon name="chart" size={14} /> الخلاصة</p>
            <p translate="no" className="mt-1 text-base font-bold leading-relaxed">{saved.result.headline}</p>
          </div>
          <ul className="space-y-2">
            {saved.result.points.map((p, i) => {
              const t = TONE[p.tone];
              return (
                <li key={i} className="rise flex gap-3 rounded-2xl border border-sand-200 bg-surface p-3" style={{ "--d": `${i * 70}ms` } as CSSProperties}>
                  <span className={cx("grid size-9 shrink-0 place-items-center rounded-full", t.cls)} aria-label={t.label}>
                    <Icon name={t.icon} size={18} />
                  </span>
                  <span translate="no" className="min-w-0">
                    <b className="block text-sm text-ink-900">{p.title}</b>
                    <span className="block text-sm leading-relaxed text-ink-700">{p.detail}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="text-center text-xs text-ink-500">
            آخر تحليل: {formatDate(saved.at)} <span className="num" dir="ltr">{new Date(saved.at).toTimeString().slice(0, 5)}</span>. التحليل اجتهاد آلي، راجع الأرقام قبل أي قرار.
          </p>
        </section>
      )}
    </div>
  );
}
