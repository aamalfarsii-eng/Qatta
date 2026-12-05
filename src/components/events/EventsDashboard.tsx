"use client";

import { useState } from "react";
import type { EventSummary, EventType, Profile } from "@/types/budget";
import { EVENT_TYPE_ICONS, EVENT_TYPE_LABELS, SUPPORTED_CURRENCIES } from "@/types/budget";
import type { NewEventInput } from "@/lib/factory";
import { formatDate, formatMoney } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";
import { AmountInput, Badge, Button, Card, EmptyState, Field, Segmented, Select, Sheet, TextInput, cx } from "../ui";

export function EventsDashboard({
  profile,
  events,
  loading,
  mode,
  onOpen,
  onCreate,
  onSignOut,
}: {
  profile: Profile;
  events: EventSummary[];
  loading: boolean;
  mode: "cloud" | "local";
  onOpen: (id: string) => void;
  onCreate: (input: NewEventInput) => void;
  onSignOut: () => void;
}) {
  const [creating, setCreating] = useState(false);

  return (
    <div className="mx-auto min-h-dvh max-w-3xl">
      <header className="safe-top bg-teal-900 px-5 pb-16 pt-6 text-white">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-saffron-500 font-black text-teal-950">ح</div>
            <div>
              <p className="text-xs text-teal-100">أهلاً</p>
              <p className="font-bold">{profile.displayName}</p>
            </div>
          </div>
          <div className="text-left">
            <p className="num text-[11px] text-teal-100">{formatPhoneDisplay(profile.phoneNormalized)}</p>
            <button onClick={onSignOut} className="text-xs font-semibold text-saffron-500 hover:underline">
              تسجيل الخروج
            </button>
          </div>
        </div>
        <h1 className="mt-6 text-2xl font-black">أحداثك</h1>
        <p className="text-sm text-teal-100">
          سفرات وحفلات ومناسبات — تظهر هنا تلقائياً أي مناسبة أضافك إليها أحد برقم جوالك.
        </p>
      </header>

      <main className="-mt-10 space-y-3 px-4 pb-28">
        {loading && <Card className="p-6 text-center text-sm text-ink-500">جارٍ التحميل…</Card>}
        {!loading && events.length === 0 && (
          <EmptyState icon="🧳" title="لا توجد أحداث بعد">
            ابدأ بإنشاء سفرة أو حفلة، وأضف أصحابك برقم الجوال.
          </EmptyState>
        )}
        {events.map((e) => {
          const over = e.actualTotal > e.plannedTotal && e.plannedTotal > 0;
          const pct = e.plannedTotal > 0 ? Math.min(100, (e.actualTotal / e.plannedTotal) * 100) : 0;
          return (
            <Card key={e.id} className="cursor-pointer p-4 transition hover:border-teal-600" onClick={() => onOpen(e.id)} role="button" tabIndex={0} onKeyDown={(ev) => ev.key === "Enter" && onOpen(e.id)}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-sand-100 text-xl">{EVENT_TYPE_ICONS[e.type]}</span>
                  <div>
                    <p className="font-bold">{e.name}</p>
                    <p className="text-xs text-ink-500">
                      {EVENT_TYPE_LABELS[e.type]} · {e.participantCount} مشارك
                      {e.startDate ? ` · ${formatDate(e.startDate)}` : ""}
                    </p>
                  </div>
                </div>
                {!e.isOwner && <Badge tone="saffron">مُضاف إليه</Badge>}
              </div>
              <div className="mt-3 flex items-baseline justify-between text-sm">
                <span className="text-ink-500">
                  الفعلي <b className="num text-ink-900">{formatMoney(e.actualTotal, e.baseCurrency)}</b>
                </span>
                <span className="text-ink-500">
                  من <span className="num">{formatMoney(e.plannedTotal, e.baseCurrency)}</span>
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sand-100">
                <div className={cx("h-full rounded-full", over ? "bg-over-600" : "bg-teal-600")} style={{ width: `${pct}%` }} />
              </div>
            </Card>
          );
        })}
        {mode === "local" && (
          <p className="pt-2 text-center text-[11px] text-ink-500">الوضع المحلي — البيانات محفوظة على هذا الجهاز فقط.</p>
        )}
      </main>

      <div className="safe-bottom fixed inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-sand-50 via-sand-50/90 px-4 pt-6">
        <Button size="lg" variant="accent" className="w-full max-w-md shadow-lg" onClick={() => setCreating(true)}>
          + حدث جديد
        </Button>
      </div>

      <Sheet open={creating} onClose={() => setCreating(false)} title="حدث جديد">
        <NewEventForm
          onSubmit={(input) => {
            onCreate(input);
            setCreating(false);
          }}
        />
      </Sheet>
    </div>
  );
}

function NewEventForm({ onSubmit }: { onSubmit: (input: NewEventInput) => void }) {
  const [name, setName] = useState("");
  const [type, setType] = useState<EventType>("trip");
  const [currency, setCurrency] = useState("SAR");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [mode, setMode] = useState<"top_down" | "bottom_up">("bottom_up");
  const [total, setTotal] = useState<number | null>(null);
  const [contingency, setContingency] = useState<number | null>(10);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-2">
        {(Object.keys(EVENT_TYPE_LABELS) as EventType[]).map((t) => (
          <button
            key={t}
            onClick={() => setType(t)}
            className={cx(
              "rounded-xl border p-2 text-center text-xs font-semibold transition",
              type === t ? "border-teal-600 bg-teal-50 text-teal-900" : "border-sand-200 text-ink-700",
            )}
          >
            <span className="block text-xl">{EVENT_TYPE_ICONS[t]}</span>
            {EVENT_TYPE_LABELS[t]}
          </button>
        ))}
      </div>
      <Field label="اسم الحدث">
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: سفرة سويسرا الصيفية" autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="تاريخ البداية">
          <TextInput type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="تاريخ النهاية">
          <TextInput type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
        </Field>
      </div>
      <Field group label="نمط الميزانية">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "bottom_up", label: "تجميع من البنود" },
            { value: "top_down", label: "ميزانية كلية أولاً" },
          ]}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        {mode === "top_down" && (
          <Field label="الميزانية الكلية">
            <AmountInput value={total} onCommit={setTotal} nullable placeholder="15,000" />
          </Field>
        )}
        <Field label="العملة الأساسية">
          <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="احتياطي الطوارئ %">
          <AmountInput value={contingency} onCommit={setContingency} nullable placeholder="10" />
        </Field>
      </div>
      <Button
        size="lg"
        className="w-full"
        disabled={!name.trim()}
        onClick={() =>
          onSubmit({
            name,
            type,
            baseCurrency: currency,
            startDate: start || null,
            endDate: end || null,
            budgetMode: mode,
            totalBudget: total ?? 0,
            contingencyPercent: contingency ?? 0,
          })
        }
      >
        إنشاء
      </Button>
    </div>
  );
}
