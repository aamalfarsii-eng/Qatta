"use client";

// «نبض حِسبة»: نظرة عامة تجمع أهم ما يحتاج انتباه المستخدم، وكل بطاقة تفتح مكانها مباشرة.
// البيانات كلها من ملخصات الأحداث ونسخة مصروف البيت المحفوظة وفواتير الجهاز: لا طلبات جديدة ولا ذكاء اصطناعي.

import { useEffect, useMemo, useState } from "react";
import type { EventSummary, Profile } from "@/types/budget";
import { dueByCurrency, GROUP_LABELS, needsAction, pulseItems, pulseSections, pulseTop, PULSE_GROUPS, PULSE_SHORTCUTS, readHiddenGroups, readShortcuts, writeHiddenGroups, writeShortcuts, type PulseGroup, type PulseHouse, type PulseItem, type PulseShortcut } from "@/lib/pulse";
import { formatMoney } from "@/lib/format";
import { shortDate } from "@/lib/dateRange";
import { PLAN_SNAPSHOT_EVENT, readPlanSnapshot } from "@/lib/planCache";
import { incomeBase, monthTotals } from "@/lib/plan";
import { monthKeyOf } from "@/lib/monthly";
import { useAlertPrefs, useWarranties } from "../bills/WarrantyNotices";
import { Icon, IconChip, type IconName } from "../Icon";
import { BigMoney, Chevron } from "../Scene";
import { Sheet } from "../ui";
import { t } from "@/lib/i18n";

export type PulseTarget = { to: "event"; id: string } | { to: "bills" } | { to: "house" } | { to: "shared" } | { to: "insights" };

const ICON: Record<PulseItem["kind"], IconName> = {
  overdue: "alert", pay: "calendar", settle: "swap", over: "alert", near: "chart", review: "check", late: "clock", warranty: "shield", "house-over": "home", "house-near": "home",
};
const GROUP_LABEL: Record<PulseGroup, string> = {
  pays: "الدفعات القادمة والمتأخرة",
  settle: "التحويلات بين المشاركين",
  budget: "الميزانيات التي قاربت تنفد",
  projects: "مهام المشاريع والاعتمادات",
  warranty: "الضمانات القريبة",
  house: "تنبيهات مصروف البيت",
  insights: "التحليل الذكي",
};
const SHORTCUT: Record<PulseShortcut, { label: string; icon: IconName }> = {
  house: { label: "مصروف البيت", icon: "home" },
  shared: { label: "المصاريف المشتركة", icon: "swap" },
};

/** مصروف البيت لهذا الشهر من آخر نسخة محفوظة على الجهاز، إن وجدت */
function houseNow(profileId: string): PulseHouse | null {
  const plan = readPlanSnapshot(profileId)?.plan;
  if (!plan) return null;
  const tt = monthTotals(plan, monthKeyOf());
  const available = incomeBase(tt) + tt.carryIn + tt.fromPockets;
  return { name: plan.household.name, currency: plan.household.currency, spent: tt.spent, available, remaining: tt.remaining };
}

/** بطاقات النبض وما يلزمها، مرة وحدة للرأس وللقائمة */
export function usePulse(profile: Profile, events: EventSummary[], today: string) {
  const prefs = useAlertPrefs();
  const warranties = useWarranties(profile.id);
  const [hidden, setHidden] = useState<Set<PulseGroup>>(() => readHiddenGroups());
  const [shortcuts, setShortcuts] = useState<PulseShortcut[]>(() => readShortcuts());
  const [house, setHouse] = useState<PulseHouse | null>(() => houseNow(profile.id));
  useEffect(() => {
    const on = () => setHouse(houseNow(profile.id));
    on();
    window.addEventListener(PLAN_SNAPSHOT_EVENT, on);
    return () => window.removeEventListener(PLAN_SNAPSHOT_EVENT, on);
  }, [profile.id]);
  const items = useMemo(
    () => pulseItems(events, today, { warranties: prefs.warranty ? warranties : [], house, hidden }),
    [events, today, warranties, prefs.warranty, house, hidden],
  );
  const toggle = (g: PulseGroup) => {
    const next = new Set(hidden);
    if (next.has(g)) next.delete(g);
    else next.add(g);
    setHidden(next);
    writeHiddenGroups(next);
  };
  const toggleShortcut = (k: PulseShortcut) => {
    const next = shortcuts.includes(k) ? shortcuts.filter((x) => x !== k) : PULSE_SHORTCUTS.filter((x) => x === k || shortcuts.includes(x));
    setShortcuts(next);
    writeShortcuts(next);
  };
  return { items, due: dueByCurrency(items), urgent: needsAction(items), hidden, toggle, shortcuts, toggleShortcut, house };
}
export type Pulse = ReturnType<typeof usePulse>;

export function PulseView({ pulse, hasData, today, loading, onGo }: {
  pulse: Pulse;
  /** عنده أحداث أو مشاريع: يظهر اختصار التحليل */
  hasData: boolean;
  today: string;
  loading: boolean;
  onGo: (target: PulseTarget) => void;
}) {
  const { items, due, urgent, hidden, toggle, shortcuts, toggleShortcut } = pulse;
  const [customizing, setCustomizing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const view = showAll ? { sections: pulseSections(items), hidden: 0 } : pulseTop(items, 3);
  const go = (i: PulseItem) => onGo(i.eventId ? { to: "event", id: i.eventId } : i.group === "house" ? { to: "house" } : { to: "bills" });

  return (
    <section aria-label="نبض حِسبة" className="pulse rise space-y-3">
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-ink-900">{loading ? "نجمع الأرقام…" : urgent ? "يحتاج انتباهك" : items.length ? "للعلم فقط" : "كل شي تمام"}</h2>
          {!loading && (
            <p className="text-sm text-ink-700">
              {urgent ? <><span className="num">{urgent}</span> {urgent === 1 ? "أمر" : "أمور"}</> : items.length ? "ما فيه شي مستعجل" : "ما فيه دفعات أو تنبيهات الحين"}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <HideAmounts />
          <button type="button" onClick={() => setCustomizing(true)} className="pulse-custom press">
            <Icon name="gear" size={16} /> تخصيص
          </button>
        </div>
      </div>

      {due.length > 0 && (
        <p className="pulse-due">
          <span>المستحق خلال 30 يومًا</span>
          {due.map((d) => <b key={d.currency} className="num">{formatMoney(d.amount, d.currency)}</b>)}
        </p>
      )}

      {!loading && view.sections.map((sec) => (
        <section key={String(sec.urgent)} aria-label={sec.urgent ? "يحتاج انتباهك" : "للعلم"} className="space-y-2">
          {/* عدد كل قسم يطابق بطاقاته: المستعجل فوق، وللعلم تحته */}
          {!sec.urgent && urgent > 0 && <h3 className="px-1 pt-1 text-sm font-bold text-ink-700">{`للعلم · ${sec.count}`}</h3>}
          {sec.groups.map((g) => (
            <div key={g.group} className="space-y-1.5">
              <p className="px-1 text-xs font-semibold text-ink-500"><span>{t(GROUP_LABELS[g.group])}</span> <span className="num">({g.items.length})</span></p>
              <ul className="pulse-grid">
                {g.items.map((i) => (
              <li key={i.key}>
              <button type="button" onClick={() => go(i)} className="pulse-card press" data-tone={i.tone}>
                <IconChip name={ICON[i.kind]} size={18} className="sm" />
                <span className="min-w-0 flex-1">
                  <span className="pulse-kind">{KIND_LABEL(i)}</span>
                  <b className="block truncate text-ink-900" translate="no">{i.what && i.kind === "pay" ? i.what : i.name}</b>
                  <span className="pulse-meta">
                    {i.kind === "pay" && <span className="truncate" translate="no">{i.name}</span>}
                    {i.kind === "warranty" && i.what && <span className="truncate" translate="no">{i.what}</span>}
                    {i.date && <span className="shrink-0">{shortDate(i.date, today)}</span>}
                    {i.pct != null && <span className="shrink-0"><span className="num">{i.pct}٪</span> {t("مصروف")}</span>}
                  </span>
                </span>
                {i.amount != null && i.currency && (
                  <span className="pulse-amount">
                    <small>{AMOUNT_LABEL[i.kind]}</small>
                    <b className="num"><BigMoney text={formatMoney(i.amount, i.currency)} /></b>
                  </span>
                )}
                {i.count != null && i.amount == null && i.kind !== "warranty" && <b className="pulse-count num">{i.count}</b>}
                <Chevron to="end" size={16} />
              </button>
            </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}

      {!loading && (view.hidden > 0 || (showAll && items.length > 3)) && (
        <button type="button" onClick={() => setShowAll(!showAll)} className="pulse-more press">
          {showAll ? <span>{t("عرض أقل")}</span> : <><span>{t("عرض الكل")}</span> <span className="num">({items.length})</span></>}
        </button>
      )}

      {!loading && shortcuts.length > 0 && (
        <div className="pulse-shortcuts" role="group" aria-label="اختصاراتك">
          {shortcuts.map((k) => (
            <button key={k} type="button" onClick={() => onGo({ to: k })} className="pulse-shortcut press">
              <Icon name={SHORTCUT[k].icon} size={16} />
              <span>{SHORTCUT[k].label}</span>
              <Chevron to="end" size={14} />
            </button>
          ))}
        </div>
      )}

      {!loading && !hidden.has("insights") && hasData && (
        <button type="button" onClick={() => onGo({ to: "insights" })} className="pulse-insights press">
          <IconChip name="spark" size={18} className="sm" />
          <span className="min-w-0 flex-1">
            <b className="block text-sm text-ink-900">التحليل الذكي لكل حساباتك</b>
            <span className="block text-xs text-ink-700">رحلاتك ومشاريعك وبيتك وفواتيرك في نظرة وحدة</span>
          </span>
          <Chevron to="end" size={16} />
        </button>
      )}

      <Sheet open={customizing} onClose={() => setCustomizing(false)} title="تخصيص النظرة العامة">
        <h3 className="mb-1 text-sm font-bold text-ink-900">البطاقات</h3>
        <p className="mb-3 text-sm text-ink-700">اختر البطاقات اللي تبيها هنا. البطاقة ما تطلع إلا إذا فيه شي يخصها.</p>
        <ul className="space-y-2">
          {PULSE_GROUPS.filter((g) => g !== "insights").map((g) => (
            <li key={g}>
              <label className="press flex min-h-12 items-center gap-3 rounded-2xl bg-sand-100 px-4 text-sm font-semibold text-ink-900">
                <input type="checkbox" className="size-5 accent-[var(--gold)]" checked={!hidden.has(g)} onChange={() => toggle(g)} />
                <span className="flex-1">{GROUP_LABEL[g]}</span>
              </label>
            </li>
          ))}
        </ul>
        <h3 className="mb-1 mt-5 text-sm font-bold text-ink-900">الاختصارات</h3>
        <p className="mb-3 text-sm text-ink-700">اختصارات تفتح لك أقسام معيّنة من هنا. ما يطلع منها إلا اللي تختاره.</p>
        <ul className="space-y-2">
          {PULSE_SHORTCUTS.map((k) => (
            <li key={k}>
              <label className="press flex min-h-12 items-center gap-3 rounded-2xl bg-sand-100 px-4 text-sm font-semibold text-ink-900">
                <input type="checkbox" className="size-5 accent-[var(--gold)]" checked={shortcuts.includes(k)} onChange={() => toggleShortcut(k)} />
                <span className="flex-1">{SHORTCUT[k].label}</span>
              </label>
            </li>
          ))}
          <li>
            <label className="press flex min-h-12 items-center gap-3 rounded-2xl bg-sand-100 px-4 text-sm font-semibold text-ink-900">
              <input type="checkbox" className="size-5 accent-[var(--gold)]" checked={!hidden.has("insights")} onChange={() => toggle("insights")} />
              <span className="flex-1">{GROUP_LABEL.insights}</span>
            </label>
          </li>
        </ul>
      </Sheet>
    </section>
  );
}

const AMOUNT_LABEL: Record<PulseItem["kind"], string> = {
  overdue: "المتأخر والقريب", pay: "المبلغ", settle: "", over: "فوق الميزانية", near: "المتبقي", review: "", late: "", warranty: "", "house-over": "العجز", "house-near": "المتبقي",
};

function KIND_LABEL(i: PulseItem): string {
  switch (i.kind) {
    case "overdue": return i.count === 1 ? "دفعة متأخرة" : "دفعات متأخرة";
    case "pay": return "دفعة قادمة";
    case "settle": return i.count === 1 ? "تحويل باقٍ للتسوية" : "تحويلات باقية للتسوية";
    case "over": return "تجاوز الميزانية";
    case "near": return "الميزانية قاربت تنفد";
    case "review": return i.count === 1 ? "مهمة تنتظر اعتمادك" : "مهام تنتظر اعتمادك";
    case "late": return i.count === 1 ? "مهمة متأخرة" : "مهام متأخرة";
    case "warranty": return "ضمان ينتهي قريبًا";
    case "house-over": return "مصروف البيت تجاوز المتاح";
    case "house-near": return "مصروف البيت قارب يخلص";
  }
}


/** إخفاء المبالغ: يغبّش كل الأرقام المالية في التطبيق، ويبقى بعد إعادة الفتح على هذا الجهاز */
function HideAmounts() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(document.documentElement.hasAttribute("data-hide-amounts")), []);
  const flip = () => {
    const next = !on;
    setOn(next);
    document.documentElement.toggleAttribute("data-hide-amounts", next);
    try { window.localStorage.setItem("qatta-hide-amounts", next ? "1" : "0"); } catch { /* */ }
  };
  return (
    <button type="button" onClick={flip} className="pulse-custom press" aria-pressed={on} aria-label={on ? "إظهار المبالغ" : "إخفاء المبالغ"} title={on ? "إظهار المبالغ" : "إخفاء المبالغ"}>
      <Icon name="eye" size={16} />
    </button>
  );
}
