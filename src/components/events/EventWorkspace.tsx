"use client";

import { useState } from "react";
import type { CategoryKey, EventBundle, ExpenseItem, Profile } from "@/types/budget";
import { EVENT_TYPE_ICONS, EVENT_TYPE_LABELS } from "@/types/budget";
import { computeTotals } from "@/lib/accounting";
import { formatDate } from "@/lib/format";
import type { StorageAdapter } from "@/lib/storage";
import { BudgetLedger } from "../budget/BudgetLedger";
import { CategoryAllocation } from "../budget/CategoryAllocation";
import { ItemForm, type ItemDraft } from "../budget/ItemForm";
import { PaymentSchedule } from "../budget/PaymentSchedule";
import { VarianceBar } from "../budget/VarianceBar";
import { SmartImport } from "../import/SmartImport";
import { ParticipantsManager } from "../participants/ParticipantsManager";
import { SmartPlanner } from "../planner/SmartPlanner";
import { SettlementView } from "../qatta/SettlementView";
import { SharePanel } from "../share/SharePanel";
import { Button, Dock, Sheet, cx } from "../ui";
import { EventSettings } from "./EventSettings";

type Tab = "budget" | "people" | "qatta" | "schedule" | "import" | "planner" | "share";

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: "budget", label: "الميزانية", icon: "🧾" },
  { key: "people", label: "المشاركون", icon: "👥" },
  { key: "qatta", label: "القطة", icon: "🔁" },
  { key: "schedule", label: "الدفعات", icon: "📆" },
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
  const [tab, setTab] = useState<Tab>("budget");
  const [editing, setEditing] = useState<{ draft: ItemDraft; isNew: boolean } | null>(null);
  const { event } = bundle;
  const totals = computeTotals(bundle);

  const upsertItem = (item: ExpenseItem) => {
    const exists = bundle.items.some((i) => i.id === item.id);
    onChange({ ...bundle, items: exists ? bundle.items.map((i) => (i.id === item.id ? item : i)) : [...bundle.items, item] });
  };
  const deleteItem = (id: string) => onChange({ ...bundle, items: bundle.items.filter((i) => i.id !== id) });
  const openNew = (categoryKey: CategoryKey = "transport", draft: ItemDraft = {}) => setEditing({ draft: { categoryKey, ...draft }, isNew: true });

  return (
    <div className="min-h-dvh pb-24">
      <header className="safe-top bg-[linear-gradient(180deg,#0c3a37,#11504b)] px-4 pt-3 text-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <button onClick={onBack} className="press grid h-9 w-9 place-items-center rounded-full bg-white/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] hover:bg-white/20" aria-label="رجوع">
            →
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="font-display truncate text-xl font-bold">
              {EVENT_TYPE_ICONS[event.type]} {event.name}
            </h1>
            <p className="truncate text-[11px] text-teal-100">
              {EVENT_TYPE_LABELS[event.type]}
              {event.startDate && ` · ${formatDate(event.startDate)}`}
              {event.endDate && ` ← ${formatDate(event.endDate)}`} · {bundle.participants.length} مشارك
            </p>
          </div>
          <span className={cx("text-[11px] font-semibold", syncState === "error" ? "text-[#ff9b85]" : "text-teal-100")}>
            {syncState === "saving" ? "جارٍ الحفظ…" : syncState === "saved" ? (storage.mode === "cloud" ? "☁︎ محفوظ" : "✓ محفوظ") : syncState === "error" ? "⚠ لم يُحفظ" : ""}
          </span>
        </div>
      </header>

      <div className="sticky top-0 z-30">
      <VarianceBar sticky={false} totals={totals} currency={event.baseCurrency} contingencyPercent={event.contingencyPercent} />

      <nav className="glass rounded-b-[22px]">
        <div className="bloom scrollbar-none mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 py-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cx(
                "press shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold",
                tab === t.key
                  ? "bg-[linear-gradient(180deg,#1d8077,#11504b)] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.22),0_6px_14px_-6px_rgb(17_80_75/0.7)]"
                  : "text-ink-700 hover:bg-white/70",
              )}
            >
              <span className="me-1">{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>
      </nav>
      </div>

      <main key={tab} className="settle mx-auto max-w-5xl space-y-4 px-4 pb-32 pt-4">
        {tab === "budget" && (
          <>
            {event.budgetMode === "top_down" && <CategoryAllocation bundle={bundle} onChange={(categories) => onChange({ ...bundle, categories })} />}
            <BudgetLedger
              bundle={bundle}
              onUpdateItem={upsertItem}
              onEditItem={(item) => setEditing({ draft: item, isNew: false })}
              onAddItem={(k) => openNew(k)}
            />
          </>
        )}
        {tab === "people" && <ParticipantsManager bundle={bundle} profile={profile} storage={storage} onChange={onChange} notify={notify} />}
        {tab === "qatta" && <SettlementView bundle={bundle} onChange={onChange} highlightParticipantId={bundle.participants.find((p) => p.profileId === profile.id)?.id} />}
        {tab === "schedule" && <PaymentSchedule bundle={bundle} />}
        {tab === "import" && <SmartImport event={event} onUse={(draft) => openNew(draft.categoryKey ?? "supplies", draft)} />}
        {tab === "planner" && (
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

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.isNew ? "بند جديد" : "تعديل البند"}>
        {editing && (
          <ItemForm
            key={editing.draft.id ?? "new"}
            event={event}
            participants={bundle.participants}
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
