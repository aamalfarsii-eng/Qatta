"use client";

import { useState } from "react";
import { BrandSignature } from "@/components/brand/BrandMark";
import type { CategoryKey, EventBundle, ExpenseItem, Profile } from "@/types/budget";
import { EVENT_TYPE_ICONS, EVENT_TYPE_LABELS } from "@/types/budget";
import { computeTotals } from "@/lib/accounting";
import { formatDate } from "@/lib/format";
import type { StorageAdapter } from "@/lib/storage";
import { BudgetLedger } from "../budget/BudgetLedger";
import { CategoryAllocation } from "../budget/CategoryAllocation";
import { ItemForm, type ItemDraft } from "../budget/ItemForm";
import { UpcomingPayments } from "../budget/UpcomingPayments";
import { VarianceBar } from "../budget/VarianceBar";
import { SmartImport } from "../import/SmartImport";
import { ParticipantsManager } from "../participants/ParticipantsManager";
import { SmartPlanner } from "../planner/SmartPlanner";
import { SettlementView } from "../qatta/SettlementView";
import { SharePanel } from "../share/SharePanel";
import { AmountInput, Button, Dock, Field, Sheet, cx } from "../ui";
import { ProjectTools } from "./ProjectTools";
import { EventSettings } from "./EventSettings";

type Tab = "budget" | "people" | "qatta" | "import" | "planner" | "share";

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "budget", label: "الميزانية", icon: "🧾" },
  { key: "people", label: "المشاركون", icon: "👥" },
  { key: "qatta", label: "القطة", icon: "🔁" },
  { key: "import", label: "استيراد", icon: "✨" },
  { key: "planner", label: "المساعد", icon: "🧭" },
  { key: "share", label: "مشاركة وإعدادات", icon: "🔗" },
];

export function EventWorkspace({
  bundle,
  profile,
  storage,
  syncState,
  onChange,
  onBack,
  onDelete,
  notify,
}: {
  bundle: EventBundle;
  profile: Profile;
  storage: StorageAdapter;
  syncState: "idle" | "saving" | "saved" | "error";
  onChange: (b: EventBundle) => void;
  onBack: () => void;
  onDelete: () => void;
  notify: (msg: string) => void;
}) {
  const [budgetSettings, setBudgetSettings] = useState(false);
  const [tab, setTab] = useState<Tab>("budget");
  const [editing, setEditing] = useState<{ draft: ItemDraft; isNew: boolean } | null>(null);
  const { event } = bundle;
  const project = event.type === "project";
  const tabs = TABS.filter((entry) => entry.key !== "planner" || event.type === "trip");
  const totals = computeTotals(bundle);

  const upsertItem = (item: ExpenseItem) => {
    const exists = bundle.items.some((i) => i.id === item.id);
    onChange({ ...bundle, items: exists ? bundle.items.map((i) => (i.id === item.id ? item : i)) : [...bundle.items, item] });
  };
  const deleteItem = (id: string) => onChange({ ...bundle, items: bundle.items.filter((i) => i.id !== id) });
  const openNew = (categoryKey: CategoryKey = bundle.categories[0]?.key ?? "supplies", draft: ItemDraft = {}) => setEditing({ draft: { ...draft, categoryKey }, isNew: true });

  return (
    <div className="min-h-dvh pb-24">
      <header className="safe-top bar-bg px-4 pt-3 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 pb-3">
          <BrandSignature width={70} />
          <span role="status" className={cx("text-[11px] font-semibold", syncState === "error" ? "text-[#ff9b85]" : "text-teal-100")}>
            {syncState === "saving" ? "جارٍ الحفظ…" : syncState === "saved" ? "محفوظ" : syncState === "error" ? "لم يُحفظ" : ""}
          </span>
        </div>
        <div className="mx-auto flex max-w-5xl items-center gap-3 pb-3">
          <button onClick={onBack} className="press grid h-9 w-9 place-items-center rounded-full bg-white/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] hover:bg-white/20" aria-label="رجوع">
            →
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold">
              {EVENT_TYPE_ICONS[event.type]} {event.name}
            </h1>
            <p className="truncate text-[11px] text-teal-100">
              {EVENT_TYPE_LABELS[event.type]}
              {event.startDate && ` · ${formatDate(event.startDate)}`}
              {event.endDate && ` ← ${formatDate(event.endDate)}`} · {bundle.participants.length} مشارك
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setBudgetSettings(true)}>تعديل المخطط</Button>
        </div>
      </header>

      <div className="sm:sticky sm:top-0 z-30">
      <VarianceBar sticky={false} totals={totals} currency={event.baseCurrency} contingencyPercent={event.contingencyPercent} />

      <nav aria-label="أدوات الميزانية" className="glass workspace-nav rounded-b-[22px]">
        <div className="bloom scrollbar-none mx-auto flex max-w-5xl gap-2 overflow-x-auto px-3 py-2">
          {tabs.map((t) => (
            <button
              key={t.key}
              aria-pressed={tab === t.key}
              onClick={() => setTab(t.key)}
              className={cx(
                "press shrink-0 rounded-full px-3.5 py-2.5 text-xs font-semibold",
                tab === t.key
                  ? "btn-primary"
                  : "text-ink-700 hover:bg-surface/70",
              )}
            >
              <span className="me-1">{t.icon}</span>
              {project && t.key === "qatta" ? "التسوية" : t.label}
            </button>
          ))}
        </div>
      </nav>
      </div>

      <main key={tab} className="settle mx-auto max-w-5xl space-y-4 px-4 pb-32 pt-4">
        {tab === "budget" && (
          <>
            <UpcomingPayments bundle={bundle} onOpenItem={(item) => setEditing({ draft: item, isNew: false })} />
            {event.budgetMode === "top_down" && <CategoryAllocation bundle={bundle} onChange={(categories) => onChange({ ...bundle, categories })} />}
            <BudgetLedger
              bundle={bundle}
              onUpdateItem={upsertItem}
              onEditItem={(item) => setEditing({ draft: item, isNew: false })}
              onAddItem={(k) => openNew(k)}
            />
            {project && <ProjectTools bundle={bundle} onChange={onChange} />}
          </>
        )}
        {tab === "people" && <ParticipantsManager bundle={bundle} profile={profile} storage={storage} onChange={onChange} notify={notify} />}
        {tab === "qatta" && <SettlementView bundle={bundle} onChange={onChange} highlightParticipantId={bundle.participants.find((p) => p.profileId === profile.id)?.id} />}
        {tab === "import" && <SmartImport event={event} onUse={(draft) => openNew(project ? bundle.categories[0]?.key : draft.categoryKey ?? "supplies", project ? { ...draft, categoryKey: undefined } : draft)} />}
        {tab === "planner" && event.type === "trip" && (
          <SmartPlanner
            bundle={bundle}
            onApply={(items) => {
              onChange({ ...bundle, items: [...bundle.items, ...items] });
              notify(`أُضيف ${items.length} بنود مخططة`);
              setTab("budget");
            }}
          />
        )}
        {tab === "share" && (
          <>
            <SharePanel bundle={bundle} mode={storage.mode} onChange={onChange} notify={notify} />
            <EventSettings bundle={bundle} canDelete={event.ownerId === profile.id} onChange={onChange} onDelete={onDelete} />
          </>
        )}
      </main>

      {(tab === "budget" || tab === "qatta") && (
        <Dock label="إضافة بند أو مصروف" onClick={() => openNew()} />
      )}

      <Sheet open={budgetSettings} onClose={() => setBudgetSettings(false)} title="تعديل الميزانية المخططة">
        <Field label="الميزانية الأساسية" hint="الاحتياطي يُحسب بشكل منفصل">
          <AmountInput value={totals.plannedBase} onCommit={(value) => {
            if (value == null || value === totals.plannedBase) return;
            onChange({ ...bundle, event: { ...event, budgetMode: "top_down", totalBudget: value } });
          }} />
        </Field>
        <Button className="mt-4 w-full" onClick={() => setBudgetSettings(false)}>تم</Button>
      </Sheet>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.isNew ? "بند جديد" : "تعديل البند"}>
        {editing && (
          <ItemForm
            key={editing.draft.id ?? "new"}
            event={event}
            participants={bundle.participants}
            categories={event.type !== "trip" ? bundle.categories : undefined}
            initial={editing.draft}
            onSave={(item) => {
              upsertItem(item);
              setEditing(null);
              notify(editing.isNew ? "أُضيف البند" : "حُفظ البند");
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
