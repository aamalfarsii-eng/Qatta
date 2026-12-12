"use client";

import { BrandMark } from "@/components/brand/BrandMark";
import { useState } from "react";
import type { EventSummary, EventType, Profile } from "@/types/budget";
import { EVENT_TYPE_ICONS, EVENT_TYPE_LABELS, SUPPORTED_CURRENCIES } from "@/types/budget";
import type { NewEventInput } from "@/lib/factory";
import { ChangePasswordForm } from "../auth/ChangePassword";
import { ThemePicker } from "../theme/ThemePicker";
import { formatDate, formatMoney } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";
import { AmountInput, Badge, Button, Card, Dock, EmptyState, Field, Segmented, Select, Sheet, TextInput, cx } from "../ui";

export function EventsDashboard({
  profile,
  section,
  onSectionChange,
  events,
  loading,
  mode,
  onOpen,
  onCreate,
  onSignOut,
  isAdmin = false,
  onChangePassword,
  onPasswordChanged,
  onRename,
}: {
  profile: Profile;
  section: "events" | "projects";
  onSectionChange: (section: "events" | "projects") => void;
  events: EventSummary[];
  loading: boolean;
  mode: "cloud" | "local";
  onOpen: (id: string) => void;
  onCreate: (input: NewEventInput) => void;
  onSignOut: () => void;
  isAdmin?: boolean;
  onChangePassword: (current: string, next: string) => Promise<void>;
  onPasswordChanged?: () => void;
  onRename: (name: string) => Promise<void>;
}) {
  const projects = section === "projects";
  const visibleEvents = events.filter((event) => (event.type === "project") === projects);
  const [creating, setCreating] = useState(false);
  const [account, setAccount] = useState<AccountView | null>(null);

  return (
    <div className="mx-auto min-h-dvh max-w-6xl">
      <header className="safe-top relative overflow-hidden rounded-b-[32px] hero-bg px-5 pb-8 pt-6 text-white">
        <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-20 h-64 w-64 rounded-full blob opacity-35 blur-3xl" />
        <div className="relative flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark className="shrink-0 rounded-xl ring-1 ring-white/20" />
            <div className="min-w-0">
              <p className="text-xs text-teal-100">أهلاً</p>
              <p className="truncate font-bold">{profile.displayName}</p>
            </div>
          </div>
          <button
            onClick={() => setAccount("menu")}
            className="press shrink-0 rounded-full bg-white/10 px-4 py-2 text-xs font-semibold shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] hover:bg-white/20"
          >
            حسابي
          </button>
        </div>
        <h1 className="font-display mt-6 text-3xl font-bold">حسبة</h1>
        <p className="text-sm text-teal-100">
          خطّط للمصاريف واعرف المدفوع والمتبقي.
        </p>

      </header>

      <main className="space-y-5 px-4 pb-32 pt-5">
        <nav aria-label="أقسام حسبة" className="flex gap-2 border-b border-sand-200 pb-3">
          <Button variant={projects ? "secondary" : "primary"} aria-pressed={!projects} onClick={() => onSectionChange("events")}>الأحداث</Button>
          <Button variant={projects ? "primary" : "secondary"} aria-pressed={projects} onClick={() => onSectionChange("projects")}>المشاريع</Button>
        </nav>
        <h2 className="font-display text-2xl font-bold">{projects ? "مشاريعك" : "أحداثك"}</h2>
        {loading && <Card className="p-6 text-center text-sm text-ink-500">جارٍ التحميل…</Card>}
        {!loading && visibleEvents.length === 0 && (
          <EmptyState icon="🧳" title={projects ? "لا توجد مشاريع بعد" : "لا توجد أحداث بعد"}>
            {projects ? "أنشئ مشروعًا وسجّل بنوده ومصاريفه." : "ابدأ بإنشاء سفرة أو حفلة، وأضف أصحابك برقم الجوال."}
          </EmptyState>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visibleEvents.map((e) => {
          const over = e.actualTotal > e.plannedTotal && e.plannedTotal > 0;
          const pct = e.plannedTotal > 0 ? Math.min(100, (e.actualTotal / e.plannedTotal) * 100) : 0;
          return (
            <Card key={e.id} className="press cursor-pointer p-4" onClick={() => onOpen(e.id)} role="button" tabIndex={0} onKeyDown={(ev) => ev.key === "Enter" && onOpen(e.id)}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-[14px] bg-surface/80 text-xl shadow-[inset_0_0_0_1px_rgb(12_58_55/0.06),0_4px_10px_-4px_rgb(12_58_55/0.15)]">{EVENT_TYPE_ICONS[e.type]}</span>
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
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-teal-900/[0.07]">
                <div className={cx("bar-fill h-full rounded-full", over ? "bg-[linear-gradient(90deg,#e0644e,#c2412d)]" : "bg-[linear-gradient(90deg,var(--color-teal-600),var(--color-teal-800))]")} style={{ width: `${pct}%` }} />
              </div>
            </Card>
          );
        })}
        </div>
        {mode === "local" && (
          <p className="pt-2 text-center text-[11px] text-ink-500">الوضع المحلي — البيانات محفوظة على هذا الجهاز فقط.</p>
        )}
      </main>

      <Dock label={projects ? "مشروع جديد" : "حدث جديد"} onClick={() => setCreating(true)} />

      <Sheet open={!!account} onClose={() => setAccount(null)} title={ACCOUNT_TITLES[account ?? "menu"]}>
        {account === "menu" && (
          <AccountMenu
            profile={profile}
            isAdmin={isAdmin}
            onPick={setAccount}
            onSignOut={() => {
              setAccount(null);
              onSignOut();
            }}
          />
        )}
        {account === "theme" && <ThemePicker />}
        {account === "password" && (
          <ChangePasswordForm
            onSubmit={onChangePassword}
            onDone={() => {
              setAccount(null);
              onPasswordChanged?.();
            }}
          />
        )}
        {account === "name" && <RenameForm current={profile.displayName} onSubmit={onRename} onDone={() => setAccount("menu")} />}
        {account && account !== "menu" && (
          <button onClick={() => setAccount("menu")} className="mt-4 w-full text-center text-xs font-semibold text-teal-700 hover:underline">
            رجوع لحسابي
          </button>
        )}
      </Sheet>

      <Sheet open={creating} onClose={() => setCreating(false)} title={projects ? "مشروع جديد" : "حدث جديد"}>
        <NewEventForm
          key={section}
          project={projects}
          onSubmit={(input) => {
            onCreate(input);
            setCreating(false);
          }}
        />
      </Sheet>
    </div>
  );
}

function NewEventForm({ onSubmit, project }: { project: boolean; onSubmit: (input: NewEventInput) => void }) {
  const [name, setName] = useState("");
  const [type, setType] = useState<EventType>(project ? "project" : "trip");
  const [currency, setCurrency] = useState("SAR");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [mode, setMode] = useState<"top_down" | "bottom_up">("bottom_up");
  const [total, setTotal] = useState<number | null>(null);
  const [contingency, setContingency] = useState<number | null>(project ? 0 : 10);

  return (
    <div className="space-y-4">
      {!project && <div className="grid grid-cols-4 gap-2">
        {(Object.keys(EVENT_TYPE_LABELS) as EventType[]).filter((t) => t !== "project").map((t) => (
          <button
            key={t}
            onClick={() => setType(t)}
            className={cx(
              "press rounded-[14px] border p-2 text-center text-xs font-semibold",
              type === t ? "border-teal-600/60 bg-teal-50/90 text-teal-900 shadow-[0_6px_16px_-8px_rgb(29_128_119/0.6)]" : "border-sand-200/80 bg-surface/50 text-ink-700",
            )}
          >
            <span className="block text-xl">{EVENT_TYPE_ICONS[t]}</span>
            {EVENT_TYPE_LABELS[t]}
          </button>
        ))}
      </div>}
      <Field label={project ? "اسم المشروع" : "اسم الحدث"}>
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder={project ? "مثال: متجر منزلي" : "مثال: سفرة سويسرا الصيفية"} autoFocus />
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

type AccountView = "menu" | "theme" | "password" | "name";
const ACCOUNT_TITLES: Record<AccountView, string> = { menu: "حسابي", theme: "المظهر", password: "تغيير الرمز السري", name: "تعديل الاسم" };

function AccountMenu({ profile, isAdmin, onPick, onSignOut }: { profile: Profile; isAdmin: boolean; onPick: (v: AccountView) => void; onSignOut: () => void }) {
  const row = "press flex w-full items-center gap-3 px-4 py-3.5 text-right text-sm font-semibold hover:bg-surface/60";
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
      <Card className="divide-y divide-sand-100 overflow-hidden">
        <button className={row} onClick={() => onPick("name")}>
          <span aria-hidden>✏️</span>
          <span className="flex-1">تعديل الاسم</span>
        </button>
        <button className={row} onClick={() => onPick("theme")}>
          <span aria-hidden>🎨</span>
          <span className="flex-1">المظهر</span>
        </button>
        <button className={row} onClick={() => onPick("password")}>
          <span aria-hidden>🔑</span>
          <span className="flex-1">الرمز السري</span>
        </button>
        {isAdmin && (
          <a className={row} href="/admin">
            <span aria-hidden>🛡️</span>
            <span className="flex-1">لوحة الأدمن</span>
          </a>
        )}
      </Card>
      <Button variant="danger" className="w-full" onClick={onSignOut}>
        تسجيل الخروج
      </Button>
    </div>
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
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: أحمد" autoFocus autoComplete="name" />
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
