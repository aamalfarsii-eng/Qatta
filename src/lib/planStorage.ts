// ============================================================
// تخزين ميزانية البيت: سحابي (Supabase) أو محلي (localStorage).
// الحفظ لكل سطر وتحويل على حدة حتى لا يكتب أحد أفراد البيت فوق تعديل غيره.
// ============================================================

import { parseShort, shortText } from "./points.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "../types/budget.ts";
import type {
  ActivityEntry,
  Household,
  HouseholdMember,
  HouseholdSettings,
  MoneyLine,
  MoneyMonth,
  MoneyTransfer,
  PlanBundle,
  Pocket,
} from "../types/plan.ts";
import type { MoneyLineEntry } from "../types/plan.ts";
import { DEFAULT_SETTINGS } from "../types/plan.ts";
import { nowIso, uuid } from "./ids.ts";
import { getSupabase } from "./supabase.ts";
import { missingTable } from "./dbErrors.ts";

export interface PlanStore {
  readonly mode: "cloud" | "local";
  listHouseholds(profile: Profile): Promise<Household[]>;
  createHousehold(profile: Profile, input: { name: string; currency: string; settings: HouseholdSettings }): Promise<string>;
  loadPlan(householdId: string): Promise<PlanBundle | null>;
  saveHousehold(h: Household): Promise<void>;
  deleteHousehold(id: string): Promise<void>;
  /** تصفير البيت: يمسح الشهور والأسطر والتحويلات، ويبقى الأفراد والجيوب والإعدادات */
  resetHousehold(id: string): Promise<void>;
  upsertMember(m: HouseholdMember): Promise<void>;
  removeMember(id: string): Promise<void>;
  upsertMonth(m: MoneyMonth): Promise<void>;
  upsertLines(lines: MoneyLine[]): Promise<void>;
  deleteLines(ids: string[]): Promise<void>;
  upsertPocket(p: Pocket): Promise<void>;
  deletePocket(id: string): Promise<void>;
  upsertTransfers(ts: MoneyTransfer[]): Promise<void>;
  deleteTransfers(ids: string[]): Promise<void>;
  /** حركات سطر مصروف؛ null إن لم تكن الميزة متاحة بعد (الجدول غير موجود في السحابة) */
  listEntries(line: MoneyLine): Promise<MoneyLineEntry[] | null>;
  addEntry(e: MoneyLineEntry): Promise<void>;
  deleteEntry(e: MoneyLineEntry): Promise<void>;
}

export function normalizeSettings(raw: unknown): HouseholdSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<HouseholdSettings>;
  const rule = (x: unknown, d: HouseholdSettings["emergency"]) => {
    const o = (x && typeof x === "object" ? x : {}) as Partial<HouseholdSettings["emergency"]>;
    return { mode: o.mode === "amount" ? ("amount" as const) : ("percent" as const), value: Number.isFinite(Number(o.value)) ? Number(o.value) : d.value };
  };
  return {
    emergency: rule(r.emergency, DEFAULT_SETTINGS.emergency),
    investment: rule(r.investment, DEFAULT_SETTINGS.investment),
    setupDone: !!r.setupDone,
    closedYears: closedYearsOf((r as { closedYears?: unknown }).closedYears),
    lineDefaults: lineDefaultsOf((r as { lineDefaults?: unknown }).lineDefaults),
  };
}

function lineDefaultsOf(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v);
    if (k && Number.isFinite(n) && n >= 0) out[k] = n;
  }
  return out;
}

function closedYearsOf(raw: unknown): HouseholdSettings["closedYears"] {
  if (!raw || typeof raw !== "object") return {};
  const out: NonNullable<HouseholdSettings["closedYears"]> = {};
  for (const [year, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{4}$/.test(year) || !v || typeof v !== "object") continue;
    const o = v as { at?: unknown; by?: unknown; transferIds?: unknown };
    out[year] = {
      at: String(o.at ?? ""),
      by: String(o.by ?? ""),
      transferIds: Array.isArray(o.transferIds) ? o.transferIds.map(String) : [],
    };
  }
  return out;
}

// ------------------------------------------------------------
// المحلي: بيت واحد لفرد واحد في المتصفح
// ------------------------------------------------------------

const LOCAL_KEY = "qatta-plan-v1";
type LocalPlans = Record<string, Omit<PlanBundle, "hidden" | "activity"> & { entries?: MoneyLineEntry[] }>;

class LocalPlanStore implements PlanStore {
  readonly mode = "local" as const;
  private key: string;
  constructor(key: string = LOCAL_KEY) { this.key = key; }

  private read(): LocalPlans {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(window.localStorage.getItem(this.key) || "{}") as LocalPlans;
    } catch {
      return {};
    }
  }
  private write(db: LocalPlans) {
    try {
      window.localStorage.setItem(this.key, JSON.stringify(db));
    } catch {
      throw new Error("تعذّر الحفظ محلياً (قد تكون مساحة المتصفح ممتلئة)");
    }
  }
  private edit(householdId: string, f: (p: LocalPlans[string]) => void) {
    const db = this.read();
    const p = db[householdId];
    if (!p) throw new Error("الميزانية غير موجودة");
    f(p);
    this.write(db);
  }
  private find(pred: (p: LocalPlans[string]) => boolean): string | null {
    const db = this.read();
    return Object.keys(db).find((k) => pred(db[k])) ?? null;
  }

  async listHouseholds(profile: Profile) {
    return Object.values(this.read())
      .filter((p) => p.household.ownerId === profile.id)
      .map((p) => p.household);
  }
  async createHousehold(profile: Profile, input: { name: string; currency: string; settings: HouseholdSettings }) {
    const id = uuid();
    const ts = nowIso();
    const household: Household = { id, name: input.name.trim() || "بيتنا", ownerId: profile.id, currency: input.currency, settings: input.settings, createdAt: ts };
    const me: HouseholdMember = { id: uuid(), householdId: id, profileId: profile.id, displayName: profile.displayName, phoneNormalized: profile.phoneNormalized, role: "manager", createdAt: ts };
    const pocket = (kind: Pocket["kind"], name: string): Pocket => ({ id: uuid(), householdId: id, kind, name, goal: null, ownerId: null, createdAt: ts });
    const db = this.read();
    db[id] = {
      household,
      members: [me],
      months: [],
      lines: [],
      pockets: [pocket("treasury", "الخزينة"), pocket("emergency", "الطوارئ"), pocket("investment", "الاستثمار")],
      transfers: [],
    };
    this.write(db);
    return id;
  }
  async loadPlan(householdId: string) {
    const p = this.read()[householdId];
    return p ? { ...p, household: { ...p.household, settings: normalizeSettings(p.household.settings) }, hidden: [], activity: [] } : null;
  }
  async saveHousehold(h: Household) {
    this.edit(h.id, (p) => (p.household = h));
  }
  async deleteHousehold(id: string) {
    const db = this.read();
    delete db[id];
    this.write(db);
  }
  async resetHousehold(id: string) {
    this.edit(id, (p) => {
      p.months = [];
      p.lines = [];
      p.transfers = [];
    });
  }
  async upsertMember(m: HouseholdMember) {
    this.edit(m.householdId, (p) => (p.members = [...p.members.filter((x) => x.id !== m.id), m]));
  }
  async removeMember(id: string) {
    const h = this.find((p) => p.members.some((m) => m.id === id));
    if (h) this.edit(h, (p) => (p.members = p.members.filter((m) => m.id !== id)));
  }
  async upsertMonth(m: MoneyMonth) {
    this.edit(m.householdId, (p) => (p.months = [...p.months.filter((x) => x.key !== m.key), m]));
  }
  async upsertLines(lines: MoneyLine[]) {
    if (!lines.length) return;
    const ids = new Set(lines.map((l) => l.id));
    this.edit(lines[0].householdId, (p) => (p.lines = [...p.lines.filter((x) => !ids.has(x.id)), ...lines]));
  }
  async listEntries(line: MoneyLine) {
    const p = this.read()[line.householdId];
    return sortEntries((p?.entries ?? []).filter((e) => e.lineId === line.id));
  }
  async addEntry(e: MoneyLineEntry) {
    this.edit(e.householdId, (p) => (p.entries = [...(p.entries ?? []).filter((x) => x.id !== e.id), e]));
  }
  async deleteEntry(e: MoneyLineEntry) {
    this.edit(e.householdId, (p) => (p.entries = (p.entries ?? []).filter((x) => x.id !== e.id)));
  }
  async deleteLines(ids: string[]) {
    const set = new Set(ids);
    const h = this.find((p) => p.lines.some((l) => set.has(l.id)));
    if (h) this.edit(h, (p) => {
      p.lines = p.lines.filter((l) => !set.has(l.id));
      if (p.entries) p.entries = p.entries.filter((e) => !set.has(e.lineId));
    });
  }
  async upsertPocket(x: Pocket) {
    this.edit(x.householdId, (p) => (p.pockets = [...p.pockets.filter((y) => y.id !== x.id), x]));
  }
  async deletePocket(id: string) {
    const h = this.find((p) => p.pockets.some((x) => x.id === id));
    if (h) this.edit(h, (p) => (p.pockets = p.pockets.filter((x) => x.id !== id)));
  }
  async upsertTransfers(ts: MoneyTransfer[]) {
    if (!ts.length) return;
    const ids = new Set(ts.map((t) => t.id));
    this.edit(ts[0].householdId, (p) => (p.transfers = [...p.transfers.filter((x) => !ids.has(x.id)), ...ts]));
  }
  async deleteTransfers(ids: string[]) {
    const set = new Set(ids);
    const h = this.find((p) => p.transfers.some((t) => set.has(t.id)));
    if (h) this.edit(h, (p) => (p.transfers = p.transfers.filter((t) => !set.has(t.id))));
  }
}

// ------------------------------------------------------------
// السحابي
// ------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
const num = (v: unknown): number => Number(v ?? 0);
const numOrNull = (v: unknown): number | null => (v == null ? null : Number(v));

function fail(error: { message: string } | null, context: string): void {
  const short = parseShort(error?.message);
  if (short) throw new Error(shortText(short.need, short.have));
  if (error) throw new Error(`${context}: ${error.message}`);
}

const toHousehold = (r: Row): Household => ({
  id: r.id,
  name: r.name,
  ownerId: r.owner_id,
  currency: r.currency,
  settings: normalizeSettings(r.settings),
  createdAt: r.created_at,
});
const toMember = (r: Row): HouseholdMember => ({
  id: r.id,
  householdId: r.household_id,
  profileId: r.profile_id,
  displayName: r.display_name,
  phoneNormalized: r.phone_normalized,
  role: r.role,
  createdAt: r.created_at,
});
const toMonth = (r: Row): MoneyMonth => ({
  householdId: r.household_id,
  key: r.month_key,
  status: r.status,
  closedAt: r.closed_at,
  closedBy: r.closed_by,
  reopenedAt: r.reopened_at,
  reopenedBy: r.reopened_by,
});
const toLine = (r: Row): MoneyLine => ({
  id: r.id,
  householdId: r.household_id,
  monthKey: r.month_key,
  kind: r.kind,
  title: r.title,
  planned: num(r.planned),
  actual: numOrNull(r.actual),
  ownerId: r.owner_id,
  isPrivate: !!r.is_private,
  recurring: !!r.recurring,
  seriesId: r.series_id,
  day: r.day,
  note: r.note,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
const toPocket = (r: Row): Pocket => ({
  id: r.id,
  householdId: r.household_id,
  kind: r.kind,
  name: r.name,
  goal: numOrNull(r.goal),
  ownerId: r.owner_id,
  createdAt: r.created_at,
});
const toTransfer = (r: Row): MoneyTransfer => ({
  id: r.id,
  householdId: r.household_id,
  fromKind: r.from_kind,
  fromRef: r.from_ref,
  toKind: r.to_kind,
  toRef: r.to_ref,
  suggested: numOrNull(r.suggested),
  amount: num(r.amount),
  status: r.status,
  reason: r.reason,
  note: r.note,
  monthKey: r.month_key,
  createdBy: r.created_by,
  createdAt: r.created_at,
  decidedBy: r.decided_by,
  decidedAt: r.decided_at,
  privateTo: r.private_to,
});
const toActivity = (r: Row): ActivityEntry => ({
  id: r.id,
  householdId: r.household_id,
  actorId: r.actor_id,
  actorName: r.actor_name ?? "",
  action: r.action,
  summary: r.summary,
  monthKey: r.month_key,
  at: r.created_at,
});

class SupabasePlanStore implements PlanStore {
  readonly mode = "cloud" as const;
  private sb: SupabaseClient;
  constructor(sb: SupabaseClient) {
    this.sb = sb;
  }

  async listHouseholds() {
    const { data, error } = await this.sb.from("households").select("*").order("created_at");
    fail(error, "تعذّر تحميل ميزانيات البيت");
    return (data ?? []).map(toHousehold);
  }
  async createHousehold(profile: Profile, input: { name: string; currency: string; settings: HouseholdSettings }) {
    const { data, error } = await this.sb.rpc("create_household", {
      p_name: input.name,
      p_currency: input.currency,
      p_display_name: profile.displayName,
      p_settings: input.settings,
    });
    fail(error, "تعذّر إنشاء مصروف البيت");
    return data as string;
  }
  async loadPlan(id: string): Promise<PlanBundle | null> {
    const q = (t: string) => this.sb.from(t).select("*").eq("household_id", id);
    const [h, members, months, lines, pockets, transfers, activity, hidden] = await Promise.all([
      this.sb.from("households").select("*").eq("id", id).maybeSingle(),
      q("household_members").order("created_at"),
      q("money_months"),
      q("money_lines").order("created_at"),
      q("pockets").order("created_at"),
      q("money_transfers").order("created_at"),
      q("money_activity").order("created_at", { ascending: false }).limit(80),
      this.sb.rpc("household_hidden_sums", { h: id }),
    ]);
    fail(h.error, "تعذّر تحميل الميزانية");
    if (!h.data) return null;
    for (const r of [members, months, lines, pockets, transfers, activity, hidden]) fail(r.error, "تعذّر تحميل الميزانية");
    return {
      household: toHousehold(h.data),
      members: (members.data ?? []).map(toMember),
      months: (months.data ?? []).map(toMonth),
      lines: (lines.data ?? []).map(toLine),
      pockets: (pockets.data ?? []).map(toPocket),
      transfers: (transfers.data ?? []).map(toTransfer),
      activity: (activity.data ?? []).map(toActivity),
      hidden: ((hidden.data ?? []) as Row[]).map((r) => ({ monthKey: r.month_key, kind: r.kind, planned: num(r.planned), actual: num(r.actual) })),
    };
  }
  async saveHousehold(h: Household) {
    const { error } = await this.sb.from("households").update({ name: h.name, currency: h.currency, settings: h.settings }).eq("id", h.id);
    fail(error, "تعذّر حفظ إعدادات البيت");
  }
  async deleteHousehold(id: string) {
    const { error } = await this.sb.from("households").delete().eq("id", id);
    fail(error, "تعذّر حذف الميزانية");
  }
  async resetHousehold(id: string) {
    // التحويلات ثم الشهور (فتنفتح الشهور المقفلة) ثم الأسطر
    const t = await this.sb.from("money_transfers").delete().eq("household_id", id);
    fail(t.error, "تعذّر تصفير التحويلات");
    const m = await this.sb.from("money_months").delete().eq("household_id", id);
    fail(m.error, "تعذّر تصفير الشهور");
    const l = await this.sb.from("money_lines").delete().eq("household_id", id);
    fail(l.error, "تعذّر تصفير الأسطر");
  }
  async upsertMember(m: HouseholdMember) {
    const { error } = await this.sb.from("household_members").upsert({
      id: m.id,
      household_id: m.householdId,
      display_name: m.displayName,
      phone_normalized: m.phoneNormalized,
      role: m.role,
    });
    fail(error, /duplicate|unique/i.test(error?.message ?? "") ? "هذا الرقم مضاف للبيت من قبل" : "تعذّر حفظ الفرد");
  }
  async removeMember(id: string) {
    const { error } = await this.sb.from("household_members").delete().eq("id", id);
    if (error && /foreign key|violates/i.test(error.message)) throw new Error("لهذا الفرد أسطر في الخطة. غيّر دوره إلى مشاهد بدل الإزالة.");
    fail(error, "تعذّر إزالة الفرد");
  }
  async upsertMonth(m: MoneyMonth) {
    const { error } = await this.sb.from("money_months").upsert({
      household_id: m.householdId,
      month_key: m.key,
      status: m.status,
      closed_at: m.closedAt,
      closed_by: m.closedBy,
      reopened_at: m.reopenedAt,
      reopened_by: m.reopenedBy,
    });
    fail(error, "تعذّر حفظ الشهر");
  }
  async upsertLines(lines: MoneyLine[]) {
    if (!lines.length) return;
    const { error } = await this.sb.from("money_lines").upsert(
      lines.map((l) => ({
        id: l.id,
        household_id: l.householdId,
        month_key: l.monthKey,
        kind: l.kind,
        title: l.title,
        planned: l.planned,
        actual: l.actual,
        owner_id: l.ownerId,
        is_private: l.isPrivate,
        recurring: l.recurring,
        series_id: l.seriesId,
        day: l.day,
        note: l.note,
        created_at: l.createdAt,
      })),
    );
    fail(error, /row-level security/i.test(error?.message ?? "") ? "ما تقدر تعدّل هذا السطر (الشهر مقفل أو السطر لغيرك)" : "تعذّر حفظ السطر");
  }
  async deleteLines(ids: string[]) {
    if (!ids.length) return;
    const { error } = await this.sb.from("money_lines").delete().in("id", ids);
    fail(error, "تعذّر حذف السطر");
  }
  async upsertPocket(p: Pocket) {
    const { error } = await this.sb.from("pockets").upsert({
      id: p.id,
      household_id: p.householdId,
      kind: p.kind,
      name: p.name,
      goal: p.goal,
      owner_id: p.ownerId,
      created_at: p.createdAt,
    });
    fail(error, "تعذّر حفظ الفائض");
  }
  async deletePocket(id: string) {
    const { error } = await this.sb.from("pockets").delete().eq("id", id);
    if (error && /foreign key|violates/i.test(error.message)) throw new Error("لهذا الفائض حركات. لا يمكن حذفه.");
    fail(error, "تعذّر حذف الفائض");
  }
  async upsertTransfers(ts: MoneyTransfer[]) {
    if (!ts.length) return;
    const { error } = await this.sb.from("money_transfers").upsert(
      ts.map((t) => ({
        id: t.id,
        household_id: t.householdId,
        from_kind: t.fromKind,
        from_ref: t.fromRef,
        to_kind: t.toKind,
        to_ref: t.toRef,
        suggested: t.suggested,
        amount: t.amount,
        status: t.status,
        reason: t.reason,
        note: t.note,
        month_key: t.monthKey,
        created_by: t.createdBy,
        created_at: t.createdAt,
        decided_by: t.decidedBy,
        decided_at: t.decidedAt,
        private_to: t.privateTo,
      })),
    );
    fail(error, /row-level security/i.test(error?.message ?? "") ? "هذه الحركة تحتاج موافقة مدير الميزانية" : "تعذّر حفظ التحويل");
  }
  async deleteTransfers(ids: string[]) {
    if (!ids.length) return;
    const { error } = await this.sb.from("money_transfers").delete().in("id", ids);
    fail(error, "تعذّر حذف التحويل");
  }
  async listEntries(line: MoneyLine) {
    const { data, error } = await this.sb.from("money_line_entries").select("*").eq("line_id", line.id).order("spent_on", { ascending: false }).order("created_at", { ascending: false }).limit(200);
    if (error) {
      if (missingTable(error)) return null;
      fail(error, "تعذّر تحميل الحركات");
    }
    return sortEntries((data ?? []).map(entryFromRow));
  }
  async addEntry(e: MoneyLineEntry) {
    const { error } = await this.sb.from("money_line_entries").insert({ id: e.id, household_id: e.householdId, line_id: e.lineId, amount: e.amount, spent_on: e.spentOn, note: e.note });
    fail(error, "تعذّر حفظ الحركة");
  }
  async deleteEntry(e: MoneyLineEntry) {
    const { error } = await this.sb.from("money_line_entries").delete().eq("id", e.id);
    fail(error, "تعذّر حذف الحركة");
  }
}

export { missingTable };

export function sortEntries(list: MoneyLineEntry[]): MoneyLineEntry[] {
  return [...list].sort((a, b) => (a.spentOn === b.spentOn ? b.createdAt.localeCompare(a.createdAt) : b.spentOn.localeCompare(a.spentOn)));
}

function entryFromRow(r: Record<string, unknown>): MoneyLineEntry {
  return {
    id: String(r.id),
    householdId: String(r.household_id),
    lineId: String(r.line_id),
    amount: Number(r.amount),
    spentOn: String(r.spent_on),
    note: r.note == null ? null : String(r.note),
    createdBy: r.created_by == null ? null : String(r.created_by),
    createdAt: String(r.created_at),
  };
}

let store: PlanStore | null = null;

export function getPlanStore(): PlanStore {
  if (!store) {
    const sb = getSupabase();
    store = sb ? new SupabasePlanStore(sb) : new LocalPlanStore();
  }
  return store;
}

// ---------- التجربة قبل التسجيل: بيت نموذجي محلي، يُمسح مع الخروج من التجربة ----------
export const DEMO_PLAN_KEY = "qatta:demo:plan";
let demoStore: LocalPlanStore | null = null;
export function getDemoPlanStore(): PlanStore {
  return (demoStore ??= new LocalPlanStore(DEMO_PLAN_KEY));
}
export function clearDemoPlan(): void {
  try { window.localStorage.removeItem(DEMO_PLAN_KEY); } catch { /* */ }
}
/** يجهّز «بيت التجربة» بأرقام نموذجية للشهر الحالي إن لم يكن موجودًا */
export async function seedDemoPlan(profile: Profile, monthKey: string, name: string): Promise<void> {
  const store = getDemoPlanStore();
  if ((await store.listHouseholds(profile)).length) return;
  const id = await store.createHousehold(profile, { name, currency: "SAR", settings: { ...DEFAULT_SETTINGS, setupDone: true } });
  const plan = await store.loadPlan(id);
  const me = plan?.members[0];
  if (!me) return;
  const ts = nowIso();
  await store.upsertMonth({ householdId: id, key: monthKey, status: "open", closedAt: null, closedBy: null, reopenedAt: null, reopenedBy: null });
  const line = (kind: MoneyLine["kind"], title: string, planned: number, actual: number | null, day: number | null, recurring = true): MoneyLine =>
    ({ id: uuid(), householdId: id, monthKey, kind, title, planned, actual, ownerId: me.id, isPrivate: false, recurring, seriesId: recurring ? uuid() : null, day, note: null, createdAt: ts, updatedAt: ts });
  await store.upsertLines([
    line("income", "الراتب", 8000, 8000, 27),
    line("fixed", "الإيجار", 2500, 2500, 1),
    line("fixed", "الكهرباء", 350, null, 15),
    line("fixed", "الجوال والنت", 300, 300, 5),
    line("variable", "المقاضي", 2000, 1240, null),
    line("variable", "البنزين", 500, 200, null),
    line("variable", "المطاعم", 600, 570, null),
  ]);
}
