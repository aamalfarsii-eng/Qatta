// ============================================================
// طبقة التخزين الموحدة:
//  • سحابي (Supabase) تلقائياً عند توفر مفاتيح البيئة
//  • محلي (localStorage) كوضع تطوير/احتياطي بدون أي إعداد
// الواجهات تتعامل مع StorageAdapter فقط ولا تعرف أي وضع يعمل.
// ============================================================

import { parseShort, shortText } from "./points.ts";
import { tracksIncome, packIncome, runningStats, unpackIncome } from "./income.ts";
import { dueInfo, upcomingPays } from "./alerts.ts";
import { LOCAL_DB_KEY } from "./boot.ts";
import { DEMO_KEY, clearDemo, seedDemo } from "./demo.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AdminOverview,
  BudgetCategory,
  BudgetEvent,
  EventBundle,
  EventSummary,
  ExpenseItem,
  Participant,
  Profile,
  Settlement,
  WeightStep,
} from "../types/budget.ts";
import type { MyTask, ProjectRole, ProjectTask } from "../types/project.ts";
import { computeTotals, computeTransfers, invalidSettlementItems, itemActualBase } from "./accounting.ts";
import { pastDate } from "./finished.ts";
import { billIdsOf } from "./billSections.ts";
import { invoiceWhat, projectInvoices } from "./projectInvoices.ts";
import { isoLocal } from "./quickDates.ts";
import { myTasksFromBundles,visibleTasks,myRole,seesAll,projectProgress,isOverdue } from "./project.ts";
import { latestMonthKey, activeParticipants, itemMonthKey, monthKeyOf } from "./monthly.ts";
import { nowIso, uuid } from "./ids.ts";
import { looksLikePhone, normalizePhone } from "./phone.ts";
import { emailRecovery, type EmailRecovery } from "./emailRecovery.ts";
import { rowPatch, sameTransfer, saveDiff } from "./merge.ts";
import { toPublicBundle } from "./privacy.ts";
import { OtpError, isAlreadyRegistered, otpError, openedBySms, saudiMobile } from "./otp.ts";
import { getSupabase, keyFingerprint } from "./supabase.ts";

export type StorageMode = "cloud" | "local";

export interface ContactResult {
  profileId: string | null;
  /** false: رقمه غير مؤكد، فلا يُربط قبل موافقة صاحب الحدث */
  linkable?: boolean;
  displayName: string;
  phoneNormalized: string | null;
}

/** أقل طول للرمز السري */
export const MIN_PASSWORD_LENGTH = 6;

/**
 * في الوضع السحابي نستخدم دخول Supabase بالإيميل وكلمة المرور، والإيميل مشتق من رقم الجوال
 * (لا يُرسل له شيء لأن تأكيد الإيميل مُعطّل). يجب أن يطابق auth_phone() في schema.sql.
 */
export function phoneToAuthEmail(normalized: string): string {
  return `qatta+${normalized.replace(/^\+/, "")}@allinlingo.com`;
}
export function authEmailToPhone(email: string | null | undefined): string | null {
  const m = email?.match(/^qatta\+(\d{8,15})@allinlingo\.com$/i);
  return m ? "+" + m[1] : null;
}

function requirePassword(password: string): string {
  if (!password || password.length < MIN_PASSWORD_LENGTH) throw new Error(`الرمز السري لازم يكون ${MIN_PASSWORD_LENGTH} خانات أو أكثر`);
  return password;
}

/** PBKDF2-SHA256 للوضع المحلي (لا نخزّن الرمز نفسه أبداً) */
async function hashPassword(password: string, saltHex?: string): Promise<{ salt: string; hash: string }> {
  const salt = saltHex ? Uint8Array.from(saltHex.match(/../g)!.map((h) => parseInt(h, 16))) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 150_000 }, key, 256);
  const hex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
  return { salt: hex(salt), hash: hex(new Uint8Array(bits)) };
}

export interface StorageAdapter {
  readonly mode: StorageMode;
  /** وضع التجربة قبل التسجيل: بيانات نموذجية محلية فقط */
  readonly demo?: boolean;
  getCurrentProfile(): Promise<Profile | null>;
  /** حساب جديد برقم الجوال ورمز سري */
  signUp(phone: string, password: string, displayName: string): Promise<Profile>;
  /** دخول برقم الجوال والرمز السري */
  signIn(phone: string, password: string): Promise<Profile>;
  signOut(): Promise<void>;
  updateDisplayName(name: string): Promise<Profile>;
  /** تغيير الرمز السري بعد التحقق من الرمز الحالي */
  changePassword(current: string, next: string): Promise<void>;
  /** حذف الحساب نهائيًا (سحابة فقط). يرمي خطأ عربيًا إذا الميزة غير مفعلة في قاعدة البيانات */
  deleteAccount?(): Promise<void>;
  /** هل المستخدم الحالي أدمن؟ (السحابي فقط) */
  isAdmin(): Promise<boolean>;
  /** إحصاءات ومستخدمو التطبيق للأدمن */
  adminOverview(): Promise<AdminOverview>;
  /** الأدمن يضع رمزاً مؤقتاً لمستخدم نسي رمزه */
  adminResetPassword(phone: string, newPassword: string): Promise<void>;
  /** الأدمن ينشئ حساباً برقم جوال ورمز مؤقت، مفعّلاً بدون رسالة تأكيد */
  adminCreateUser(phone: string, displayName: string, password: string): Promise<void>;
  /** الأدمن يفعّل حساباً عالقاً بشاشة تأكيد الرقم */
  adminActivateUser(phone: string): Promise<void>;
  /** الأدمن يحذف حساب مستخدم نهائياً */
  adminDeleteUser(phone: string): Promise<void>;
  listEvents(profile: Profile): Promise<EventSummary[]>;
  getBundle(eventId: string): Promise<EventBundle | null>;
  /** نسخة محفوظة في الذاكرة (بدون شبكة) لفتح الحدث فوراً، ثم يتحدّث من الخادم */
  peekBundle?(eventId: string): EventBundle | null;
  /** متى وصلت النسخة المحفوظة في الذاكرة من الخادم */
  bundleLoadedAt?(eventId: string): number | undefined;
  /** seen: نسخة الخادم التي بُني عليها هذا الحفظ. يُكتب ما اختلف عنها ويُحذف ما كان فيها وأُزيل، ولا يُلمس غيرها */
  saveBundle(bundle: EventBundle, seen?: EventBundle | null): Promise<void>;
  deleteEvent(eventId: string): Promise<void>;
  /** ما أُخفي قديمًا يُرجع بـ false (للمالك) */
  setArchived(eventId: string, archived: boolean): Promise<void>;
  /** المشاريع: حفظ مهمة واحدة أو حذفها (كل مهمة تُحفظ وحدها حتى لا يمسح أحد تعديل غيره) */
  saveTask(task: ProjectTask, expected?:string|null): Promise<ProjectTask>;
  deleteTask(eventId: string, taskId: string, expected?:string): Promise<void>;
  /** مهامي من كل المشاريع */
  listMyTasks(profile: Profile): Promise<MyTask[]>;
  searchContacts(query: string, profile: Profile): Promise<ContactResult[]>;
  /** صفحة المشاركة: يعيد نسخة عامة (بدون أرقام جوالات صريحة) */
  getSharedBundle(token: string): Promise<EventBundle | null>;
  /** من صاحب هذا الرقم في الحدث المشترك؟ المطابقة تتم عند من يملك الأرقام، والصفحة لا تستلمها */
  matchSharedParticipant(token: string, phoneInput: string): Promise<string | null>;
  sharedSaveItem(token: string, item: ExpenseItem): Promise<void>;
  sharedDeleteItem(token: string, itemId: string): Promise<void>;
  /** الدخول برمز SMS (السحابة فقط) */
  otp?: OtpAuth;
  /** استعادة الرمز السري بالبريد (السحابة فقط) */
  recovery?: EmailRecovery;
}

export interface OtpAuth {
  /** إرسال رمز. create=false لا ينشئ حسابًا جديدًا إذا لم يكن الرقم مربوطًا */
  send(phone: string, create: boolean, displayName?: string): Promise<void>;
  /** التحقق من الرمز وفتح الجلسة */
  verify(phone: string, token: string, displayName?: string): Promise<Profile>;
  /** ربط رقم الجوال بالحساب الحالي (المسجل بالرمز السري). true = مربوط أصلاً، لا رمز يُرسل */
  linkStart(phone: string): Promise<boolean>;
  linkVerify(phone: string, token: string): Promise<void>;
  /** الرقم المربوط للدخول برسالة، أو null */
  linkedPhone(): Promise<string | null>;
  /** تأكيد عملية حساسة (حذف الحساب): رمز إلى الرقم المربوط بالحساب الحالي */
  confirmStart(): Promise<void>;
  confirmVerify(token: string): Promise<void>;
  /** حساب جديد سجّل بالرمز السري ولم يؤكد رقمه برسالة بعد */
  needsVerify(): Promise<boolean>;
  /** أول دخول برسالة لحساب بالرمز السري لم يتأكد رقمه من قبل: نسأل صاحبه عن الرمز القديم */
  needsPinChoice(): Promise<boolean>;
  /** رمز سري جديد يُخرج الأجهزة الأخرى، أو null لإبقاء الحالي */
  choosePin(next: string | null): Promise<void>;
  /** هل تأكد صاحب الجلسة برسالة قبل قليل؟ عندها يعيّن رمزًا سريًا جديدًا دون الحالي ودون رسالة ثانية */
  resetReady(): Promise<boolean>;
  resetPassword(next: string): Promise<void>;
}

export function summarize(bundle: EventBundle, profile: Profile | null): EventSummary {
  // القطة الشهرية: البطاقة تعرض آخر شهر فقط
  // Carry affects balances only. Skip recomputing past months for dashboard totals.
  const month = bundle.event.type === "monthly" ? latestMonthKey(bundle) : null;
  const t = computeTotals(month ? { ...bundle, participants: activeParticipants(bundle,month), items: bundle.items.filter(item => itemMonthKey(item,month) === month) } : bundle);
  let projectStats:EventSummary["projectStats"];
  if(profile && bundle.event.type==="project"){
    const shown=visibleTasks(bundle,profile);
    const restricted=!seesAll(myRole(bundle,profile));
    projectStats={
      restricted,
      progress:Math.round(100*projectProgress(restricted?[]:bundle.event.phases??[],shown)),
      late:shown.filter(t=>isOverdue(t)).length,
      review:shown.filter(t=>t.status==="review").length,
      mine:myTasksFromBundles([bundle],profile)
    };
  }
  const billIds = billIdsOf(bundle.items);
  const past = bundle.event.type !== "project" && bundle.event.type !== "monthly" && !bundle.event.archivedAt && pastDate(bundle.event, isoLocal(new Date()));
  const shares = bundle.event.type !== "project" && bundle.event.type !== "monthly" && !bundle.event.archivedAt;
  const invalid = shares ? invalidSettlementItems(bundle).length : 0;
  const moves = shares && !invalid ? computeTransfers(bundle).length : 0;
  const unsettled = past ? moves || invalid : 0;
  const pays = bundle.event.type === "monthly" ? [] : upcomingPays(bundle);
  return {
    // Latest three owner entries only. No extra reads or notes in the summary cache.
    ...(profile && profile.id === bundle.event.ownerId && !projectStats?.restricted && !bundle.event.archivedAt && !month && !tracksIncome(bundle) ? {
      recentPaid: bundle.items.filter(i => i.actualAmount != null)
        .sort((a,b) => (b.updatedAt || b.createdAt || "").localeCompare(a.updatedAt || a.createdAt || "")).slice(0,3)
        .map(i => ({ id:i.id, title:i.title, amount:itemActualBase(i,bundle.event.baseCurrency)!, updatedAt:i.updatedAt || i.createdAt || "" })),
    } : {}),
    ...(unsettled ? { unsettled } : {}),
    ...(moves ? { moves } : {}),
    ...(pays.length ? { pays } : {}),
    ...(billIds.length ? { billIds, bills: projectInvoices(bundle).map((v) => ({ id: v.id, vendor: v.vendor, date: v.date, total: v.total, what: invoiceWhat(v) })) } : {}),
    projectStats,
    id: bundle.event.id,
    name: bundle.event.name,
    type: bundle.event.type,
    baseCurrency: bundle.event.baseCurrency,
    startDate: bundle.event.startDate,
    endDate: bundle.event.endDate,
    participantCount: bundle.participants.filter((p) => !p.removedAt).length,
    plannedTotal: t.plannedWithContingency,
    actualTotal: t.actualTotal,
    updatedAt: bundle.event.updatedAt,
    isOwner: !!profile && bundle.event.ownerId === profile.id,
    archivedAt: bundle.event.archivedAt ?? null,
    running: runningStats(bundle, monthKeyOf()),
    due: bundle.event.type === "monthly" ? undefined : dueInfo(bundle),
  };
}

function isMember(bundle: EventBundle, profile: Profile): boolean {
  return (
    bundle.event.ownerId === profile.id ||
    bundle.participants.some((p) => p.profileId === profile.id || (!!p.phoneNormalized && p.phoneNormalized === profile.phoneNormalized))
  );
}

function requirePhone(phone: string): string {
  const n = normalizePhone(phone);
  if (!n) throw new Error("رقم الجوال غير صحيح");
  return n;
}

// ============================================================
// الوضع المحلي (localStorage)
// ============================================================

interface LocalDb {
  version: 1;
  currentProfileId: string | null;
  profiles: Profile[];
  bundles: Record<string, EventBundle>;
  /** بصمات الرموز السرية حسب معرّف الملف */
  secrets?: Record<string, { salt: string; hash: string }>;
}

const LOCAL_KEY = LOCAL_DB_KEY;

class LocalAdapter implements StorageAdapter {
  readonly mode = "local" as const;
  private readonly key: string;
  readonly demo: boolean;
  constructor(key: string = LOCAL_KEY, demo = false) {
    this.key = key;
    this.demo = demo;
  }

  private read(): LocalDb {
    const empty: LocalDb = { version: 1, currentProfileId: null, profiles: [], bundles: {} };
    if (typeof window === "undefined") return empty;
    try {
      const raw = window.localStorage.getItem(this.key);
      if (!raw) return empty;
      const db = JSON.parse(raw) as LocalDb;
      return { ...empty, ...db };
    } catch {
      return empty;
    }
  }

  private write(db: LocalDb): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(this.key, JSON.stringify(db));
    } catch {
      throw new Error("تعذّر الحفظ محلياً (قد تكون مساحة المتصفح ممتلئة)");
    }
  }

  async getCurrentProfile(): Promise<Profile | null> {
    const db = this.read();
    return db.profiles.find((p) => p.id === db.currentProfileId) ?? null;
  }

  /** ربط المشاركات المضافة بنفس الرقم بهذا الملف (كما يفعل trigger قاعدة البيانات) */
  private linkParticipants(db: LocalDb, profile: Profile): void {
    for (const b of Object.values(db.bundles)) {
      for (const part of b.participants) {
        if (part.phoneNormalized === profile.phoneNormalized && !part.profileId) part.profileId = profile.id;
      }
    }
  }

  async signUp(phone: string, password: string, displayName: string): Promise<Profile> {
    const normalized = requirePhone(phone);
    requirePassword(password);
    const name = displayName.trim();
    if (!name) throw new Error("اكتب اسمك ليظهر للمشاركين");
    const db = this.read();
    db.secrets ??= {};
    let profile = db.profiles.find((p) => p.phoneNormalized === normalized);
    if (profile && db.secrets[profile.id]) throw new Error("هذا الرقم مسجّل من قبل — اختر «دخول»");
    if (!profile) {
      profile = { id: uuid(), phoneNormalized: normalized, displayName: name, createdAt: nowIso() };
      db.profiles.push(profile);
    } else {
      // حساب قديم بدون رمز سري: نثبّت الرمز ونحدّث الاسم
      profile = { ...profile, displayName: name };
      db.profiles = db.profiles.map((p) => (p.id === profile!.id ? profile! : p));
    }
    db.secrets[profile.id] = await hashPassword(password);
    this.linkParticipants(db, profile);
    db.currentProfileId = profile.id;
    this.write(db);
    return profile;
  }

  async signIn(phone: string, password: string): Promise<Profile> {
    const normalized = requirePhone(phone);
    if (!password) throw new Error("اكتب الرمز السري");
    const db = this.read();
    db.secrets ??= {};
    const profile = db.profiles.find((p) => p.phoneNormalized === normalized);
    if (!profile) throw new Error("ما فيه حساب بهذا الرقم على هذا الجهاز — اختر «حساب جديد»");
    const secret = db.secrets[profile.id];
    if (!secret) {
      // حساب أُنشئ قبل إضافة الرموز السرية: أول رمز يُكتب يصبح رمزه
      requirePassword(password);
      db.secrets[profile.id] = await hashPassword(password);
    } else {
      const { hash } = await hashPassword(password, secret.salt);
      if (hash !== secret.hash) throw new Error("الرمز السري غير صحيح");
    }
    this.linkParticipants(db, profile);
    db.currentProfileId = profile.id;
    this.write(db);
    return profile;
  }

  async signOut(): Promise<void> {
    const db = this.read();
    db.currentProfileId = null;
    this.write(db);
  }

  async changePassword(current: string, next: string): Promise<void> {
    requirePassword(next);
    const db = this.read();
    db.secrets ??= {};
    const id = db.currentProfileId;
    if (!id) throw new Error("لم يتم تسجيل الدخول");
    const secret = db.secrets[id];
    if (secret) {
      const { hash } = await hashPassword(current, secret.salt);
      if (hash !== secret.hash) throw new Error("الرمز الحالي غير صحيح");
    }
    if (current === next) throw new Error("الرمز الجديد لازم يختلف عن الحالي");
    db.secrets[id] = await hashPassword(next);
    this.write(db);
  }

  async isAdmin(): Promise<boolean> {
    return false;
  }

  async adminOverview(): Promise<AdminOverview> {
    throw new Error("لوحة الأدمن تحتاج المزامنة السحابية (Supabase)");
  }

  async adminResetPassword(): Promise<void> {
    throw new Error("لوحة الأدمن تحتاج المزامنة السحابية (Supabase)");
  }

  async adminCreateUser(): Promise<void> {
    throw new Error("لوحة الأدمن تحتاج المزامنة السحابية (Supabase)");
  }

  async adminActivateUser(): Promise<void> {
    throw new Error("لوحة الأدمن تحتاج المزامنة السحابية (Supabase)");
  }

  async adminDeleteUser(): Promise<void> {
    throw new Error("لوحة الأدمن تحتاج المزامنة السحابية (Supabase)");
  }

  async updateDisplayName(name: string): Promise<Profile> {
    const db = this.read();
    const cur = db.profiles.find((p) => p.id === db.currentProfileId);
    if (!cur) throw new Error("لم يتم تسجيل الدخول");
    const updated = { ...cur, displayName: name.trim() || cur.displayName };
    db.profiles = db.profiles.map((p) => (p.id === cur.id ? updated : p));
    this.write(db);
    return updated;
  }

  async listEvents(profile: Profile): Promise<EventSummary[]> {
    const db = this.read();
    return Object.values(db.bundles)
      .filter((b) => isMember(b, profile))
      .map((b) => summarize(b, profile))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getBundle(eventId: string): Promise<EventBundle | null> {
    return this.read().bundles[eventId] ?? null;
  }

  async saveBundle(bundle: EventBundle): Promise<void> {
    const db = this.read();
    const { carry: _carry, ...stored } = bundle;
    db.bundles[bundle.event.id] = stored;
    this.write(db);
  }

  async deleteEvent(eventId: string): Promise<void> {
    const db = this.read();
    delete db.bundles[eventId];
    this.write(db);
  }

  async saveTask(task: ProjectTask, expected?:string|null): Promise<ProjectTask> {
    const db = this.read();
    const b = db.bundles[task.eventId];
    if (!b) throw new Error("المشروع غير موجود");
    const tasks = b.tasks ?? [];
    if(expected!==undefined&&(tasks.find(t=>t.id===task.id)?.updatedAt??null)!==expected)throw Error("تغيّرت المهمة. أعد فتح المشروع.");
    b.tasks = tasks.some((t) => t.id === task.id) ? tasks.map((t) => (t.id === task.id ? task : t)) : [...tasks, task];
    this.write(db);return task;
  }

  async deleteTask(eventId: string, taskId: string, expected?:string): Promise<void> {
    const db = this.read();
    const b = db.bundles[eventId];
    if (!b) return;
    if(expected&&b.tasks?.find(t=>t.id===taskId)?.updatedAt!==expected)throw Error("تغيّرت المهمة. أعد فتح المشروع.");
    b.tasks = (b.tasks ?? []).filter((t) => t.id !== taskId);
    this.write(db);
  }

  async listMyTasks(profile: Profile): Promise<MyTask[]> {
    const db = this.read();
    return myTasksFromBundles(Object.values(db.bundles).filter((b) => !b.event.archivedAt && isMember(b, profile)), profile);
  }

  async setArchived(eventId: string, archived: boolean): Promise<void> {
    const db = this.read();
    const b = db.bundles[eventId];
    if (!b) throw new Error("الحدث غير موجود");
    b.event = { ...b.event, archivedAt: archived ? nowIso() : null };
    this.write(db);
  }

  async searchContacts(query: string, profile: Profile): Promise<ContactResult[]> {
    const db = this.read();
    const q = query.trim();
    if (!q) return [];
    const phone = looksLikePhone(q) ? normalizePhone(q) : null;
    const map = new Map<string, ContactResult>();
    const consider = (c: ContactResult) => {
      const key = c.phoneNormalized ?? `name:${c.displayName}`;
      if (!map.has(key) || (c.profileId && !map.get(key)!.profileId)) map.set(key, c);
    };
    for (const p of db.profiles) {
      if (p.id === profile.id) continue;
      if ((phone && p.phoneNormalized === phone) || (!phone && p.displayName.includes(q))) {
        consider({ profileId: p.id, displayName: p.displayName, phoneNormalized: p.phoneNormalized });
      }
    }
    // جهات سبق إضافتها في أحداث المستخدم
    for (const b of Object.values(db.bundles)) {
      if (!isMember(b, profile)) continue;
      for (const part of b.participants) {
        if (part.profileId === profile.id || part.phoneNormalized === profile.phoneNormalized) continue;
        if ((phone && part.phoneNormalized === phone) || (!phone && part.displayName.includes(q))) {
          consider({ profileId: part.profileId, displayName: part.displayName, phoneNormalized: part.phoneNormalized });
        }
      }
    }
    return [...map.values()].slice(0, 10);
  }

  async getSharedBundle(token: string): Promise<EventBundle | null> {
    const b = Object.values(this.read().bundles).find((x) => x.event.shareToken === token);
    return b ? toPublicBundle(b) : null;
  }

  async matchSharedParticipant(token: string, phoneInput: string): Promise<string | null> {
    const phone = normalizePhone(phoneInput);
    const b = Object.values(this.read().bundles).find((x) => x.event.shareToken === token);
    return (phone && b?.participants.find((p) => p.phoneNormalized === phone)?.id) || null;
  }

  async sharedSaveItem(token: string, item: ExpenseItem): Promise<void> {
    const db = this.read();
    const b = Object.values(db.bundles).find((x) => x.event.shareToken === token);
    if (!b) throw new Error("الحدث غير متوفر على هذا الجهاز");
    if (b.event.sharePermission !== "edit") throw new Error("غير مسموح بالتعديل على هذا الرابط");
    const exists = b.items.some((i) => i.id === item.id);
    b.items = exists ? b.items.map((i) => (i.id === item.id ? item : i)) : [...b.items, item];
    b.event.updatedAt = nowIso();
    this.write(db);
  }

  async sharedDeleteItem(token: string, itemId: string): Promise<void> {
    const db = this.read();
    const b = Object.values(db.bundles).find((x) => x.event.shareToken === token);
    if (!b) throw new Error("الحدث غير متوفر على هذا الجهاز");
    if (b.event.sharePermission !== "edit") throw new Error("غير مسموح بالتعديل على هذا الرابط");
    b.items = b.items.filter((i) => i.id !== itemId);
    this.write(db);
  }
}

// ============================================================
// الوضع السحابي (Supabase)
// ============================================================

type Row = Record<string, unknown>;
/** يُطلق إذا انحفظ الحدث بدون حجوزاته لأن قاعدة البيانات تحتاج ترحيل 202612190004 */
export const BOOKINGS_PENDING_EVENT = "qatta-bookings-pending";
const num = (v: unknown, d = 0): number => (v == null || v === "" ? d : Number(v));
const str = (v: unknown): string | null => (v == null ? null : String(v));

function rowToEvent(r: Row): BudgetEvent {
  return {
    id: String(r.id),
    phases: Array.isArray(r.project_phases) ? r.project_phases as BudgetEvent["phases"] : undefined,
    bookings: Array.isArray(r.trip_bookings) && r.trip_bookings.length ? (r.trip_bookings as BudgetEvent["bookings"]) : undefined,
    archivedAt: str(r.archived_at),
    months: Array.isArray(r.qatta_months) && r.qatta_months.length ? (r.qatta_months as BudgetEvent["months"]) : undefined,
    ownerId: String(r.owner_id),
    name: String(r.name),
    type: r.type as BudgetEvent["type"],
    baseCurrency: String(r.base_currency),
    startDate: str(r.start_date),
    endDate: str(r.end_date),
    budgetMode: r.budget_mode as BudgetEvent["budgetMode"],
    totalBudget: num(r.total_budget),
    contingencyPercent: num(r.contingency_percent),
    shareToken: String(r.share_token),
    sharePermission: r.share_permission as BudgetEvent["sharePermission"],
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

const eventToRow = (e: BudgetEvent): Row => ({
  id: e.id,
  ...(e.type === "project" ? { project_phases: e.phases ?? [] } : {}),
  // الحجوزات تُرسل فقط إذا الحدث فيه حجوزات، حتى لا يتأثر الحفظ قبل تشغيل ترحيلها
  ...(e.bookings !== undefined ? { trip_bookings: e.bookings } : {}),
  // أعمدة القطة الشهرية تُرسل فقط لهذا النوع حتى لا يتأثر الحفظ قبل تشغيل ترحيلها
  ...(e.type === "monthly" ? { qatta_months: e.months ?? [] } : {}),
  owner_id: e.ownerId,
  name: e.name,
  type: e.type,
  base_currency: e.baseCurrency,
  start_date: e.startDate,
  end_date: e.endDate,
  budget_mode: e.budgetMode,
  total_budget: e.totalBudget,
  contingency_percent: e.contingencyPercent,
  share_token: e.shareToken,
  share_permission: e.sharePermission,
});

const rowToParticipant = (r: Row): Participant => ({
  id: String(r.id),
  eventId: String(r.event_id),
  profileId: str(r.profile_id),
  displayName: String(r.display_name),
  phoneNormalized: str(r.phone_normalized),
  weight: num(r.weight, 1),
  createdAt: String(r.created_at ?? nowIso()),
  ...(r.active_from ? { activeFrom: String(r.active_from) } : {}),
  ...(r.active_to ? { activeTo: String(r.active_to) } : {}),
  ...(Array.isArray(r.weight_history) && r.weight_history.length ? { weightHistory: r.weight_history as WeightStep[] } : {}),
  ...(r.project_role ? { projectRole: r.project_role as ProjectRole } : {}),
  ...(r.access === "view" ? { access: "view" as const } : {}),
  ...(r.removed_at ? { removedAt: String(r.removed_at) } : {}),
});

const participantToRow = (p: Participant): Row => ({
  id: p.id,
  event_id: p.eventId,
  profile_id: p.profileId,
  display_name: p.displayName,
  phone_normalized: p.phoneNormalized,
  weight: p.weight,
  ...(p.activeFrom !== undefined ? { active_from: p.activeFrom } : {}),
  ...(p.activeTo !== undefined ? { active_to: p.activeTo } : {}),
  ...(p.weightHistory !== undefined ? { weight_history: p.weightHistory?.length ? p.weightHistory : null } : {}),
  ...(p.projectRole !== undefined ? { project_role: p.projectRole } : {}),
  // نرسل الصلاحية دايماً: الحفظ الجماعي يعبّي الأعمدة الناقصة بـ null والعمود ما يقبلها
  access: p.access ?? "edit",
  // نرسله فقط لما يكون محذوف، عشان الحفظ العادي ما يعتمد على العمود
  ...(p.removedAt ? { removed_at: p.removedAt } : {}),
});

const rowToTask = (r: Row): ProjectTask => ({
  id: String(r.id),
  eventId: String(r.event_id),
  phaseId: str(r.phase_id),
  sectionId: str(r.section_id),
  title: String(r.title),
  status: (r.status as ProjectTask["status"]) ?? "pending",
  pauseReason: str(r.pause_reason),
  assigneeId: str(r.assignee_participant_id),
  startDate: str(r.start_date),
  dueDate: str(r.due_date),
  doneAt: str(r.done_at),
  approvedBy: str(r.approved_by),
  checklist: Array.isArray(r.checklist) ? (r.checklist as ProjectTask["checklist"]) : [],
  notes: str(r.notes),
  sort: num(r.sort),
  createdAt: String(r.created_at ?? nowIso()),
  updatedAt: String(r.updated_at ?? nowIso()),
});

const taskToRow = (t: ProjectTask): Row => ({
  id: t.id,
  event_id: t.eventId,
  phase_id: t.phaseId,
  section_id: t.sectionId,
  title: t.title,
  status: t.status,
  pause_reason: t.pauseReason,
  assignee_participant_id: t.assigneeId,
  start_date: t.startDate,
  due_date: t.dueDate,
  done_at: t.doneAt,
  approved_by: t.approvedBy,
  checklist: t.checklist,
  notes: t.notes,
  sort: t.sort,
});

const rowToCategory = (r: Row): BudgetCategory => ({
  id: String(r.id),
  eventId: String(r.event_id),
  key: r.key as BudgetCategory["key"],
  name: String(r.name),
  allocatedAmount: num(r.allocated_amount),
});

const categoryToRow = (c: BudgetCategory): Row => ({
  id: c.id,
  event_id: c.eventId,
  key: c.key,
  name: c.name,
  allocated_amount: c.allocatedAmount,
});

function rowToItem(r: Row, excluded: string[]): ExpenseItem {
  return {
    id: String(r.id),
    eventId: String(r.event_id),
    title: String(r.title),
    vendor: str(r.vendor),
    categoryKey: r.category_key as ExpenseItem["categoryKey"],
    status: r.status as ExpenseItem["status"],
    currency: String(r.currency),
    exchangeRate: num(r.exchange_rate, 1),
    plannedAmount: num(r.planned_amount),
    contractId: "contract_id" in r ? str(r.contract_id) : undefined,
    phaseId: "project_phase_id" in r ? str(r.project_phase_id) : undefined,
    ...(r.month_key ? { monthKey: String(r.month_key) } : {}),
    ...(r.recurring === true ? { recurring: true } : {}),
    actualAmount: r.actual_amount == null ? null : num(r.actual_amount),
    paidByParticipantId: str(r.paid_by_participant_id),
    dueDate: str(r.due_date),
    excludedParticipantIds: excluded,
    ...(r.split_rule && typeof r.split_rule === "object" ? { splitRule: r.split_rule as ExpenseItem["splitRule"] } : {}),
    ...(Array.isArray(r.payers) && r.payers.length ? { payers: r.payers as ExpenseItem["payers"] } : {}),
    notes: str(r.notes),
    createdAt: String(r.created_at ?? nowIso()),
    updatedAt: String(r.updated_at ?? nowIso()),
  };
}

const itemToRow = (i: ExpenseItem): Row => ({
  id: i.id,
  event_id: i.eventId,
  category_key: i.categoryKey,
  title: i.title,
  vendor: i.vendor,
  status: i.status,
  currency: i.currency,
  exchange_rate: i.exchangeRate,
  planned_amount: i.plannedAmount,
  ...(i.contractId !== undefined ? {contract_id:i.contractId}:{}),
  ...(i.phaseId !== undefined ? { project_phase_id: i.phaseId } : {}),
  ...(i.monthKey !== undefined ? { month_key: i.monthKey } : {}),
  recurring: !!i.recurring,
  actual_amount: i.actualAmount,
  paid_by_participant_id: i.paidByParticipantId,
  due_date: i.dueDate,
  notes: i.notes,
  // الأعمدة الجديدة تُرسل فقط عند استخدامها حتى تبقى البنود القديمة متوافقة
  ...(i.splitRule !== undefined ? { split_rule: i.splitRule && i.splitRule.mode !== "weight" ? i.splitRule : null } : {}),
  ...(i.payers !== undefined ? { payers: i.payers && i.payers.length ? i.payers : null } : {}),
});

const rowToSettlement = (r: Row): Settlement => ({
  id: String(r.id),
  eventId: String(r.event_id),
  fromParticipantId: String(r.from_participant_id),
  toParticipantId: String(r.to_participant_id),
  amount: num(r.amount),
  completedAt: String(r.completed_at),
  ...(r.month_key ? { monthKey: String(r.month_key) } : {}),
  ...(r.confirmation ? { confirmation: r.confirmation as Settlement["confirmation"] } : {}),
  ...(r.confirmed_at ? { confirmedAt: String(r.confirmed_at) } : {}),
  ...(r.proof_path ? { proofPath: String(r.proof_path) } : {}),
  ...(r.note ? { note: String(r.note) } : {}),
});

const settlementToRow = (s: Settlement): Row => ({
  id: s.id,
  event_id: s.eventId,
  from_participant_id: s.fromParticipantId,
  to_participant_id: s.toParticipantId,
  amount: s.amount,
  completed_at: s.completedAt,
  ...(s.monthKey !== undefined ? { month_key: s.monthKey } : {}),
  ...(s.confirmation !== undefined ? { confirmation: s.confirmation } : {}),
  ...(s.confirmedAt !== undefined ? { confirmed_at: s.confirmedAt } : {}),
  ...(s.proofPath !== undefined ? { proof_path: s.proofPath } : {}),
  ...(s.note !== undefined ? { note: s.note } : {}),
});

export function rowsToBundle(r: Row): EventBundle {
  const splits = (r.expense_splits as Row[] | undefined) ?? (r.splits as Row[] | undefined) ?? [];
  const excludedByItem = new Map<string, string[]>();
  for (const s of splits) {
    if (s.included === false) {
      const k = String(s.item_id);
      excludedByItem.set(k, [...(excludedByItem.get(k) ?? []), String(s.participant_id)]);
    }
  }
  const items = ((r.expense_items as Row[] | undefined) ?? (r.items as Row[] | undefined) ?? [])
    .map((i) => rowToItem(i, excludedByItem.get(String(i.id)) ?? []))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return unpackIncome({
    event: rowToEvent((r.event as Row | undefined) ?? r),
    participants: ((r.event_participants as Row[] | undefined) ?? (r.participants as Row[] | undefined) ?? [])
      .map(rowToParticipant)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    categories: ((r.budget_categories as Row[] | undefined) ?? (r.categories as Row[] | undefined) ?? []).map(rowToCategory),
    items,
    settlements: ((r.settlements as Row[] | undefined) ?? []).map(rowToSettlement),
    ...(Array.isArray(r.project_tasks)
      ? { tasks: (r.project_tasks as Row[]).map(rowToTask).sort((a, b) => a.sort - b.sort || a.createdAt.localeCompare(b.createdAt)) }
      : {}),
  });
}

/** ذاكرة مؤقتة محدودة الحجم: الأقدم استخداماً يخرج أولاً، فما تكبر مع الوقت */
export class BundleCache {
  private map = new Map<string, EventBundle>();
  private stamps = new Map<string, number>();
  constructor(private limit = 30) {}
  /** متى وصلت النسخة من الخادم أو حُفظت فيه */
  loadedAt(id: string): number | undefined {
    return this.map.has(id) ? this.stamps.get(id) : undefined;
  }
  get(id: string): EventBundle | null {
    const b = this.map.get(id);
    if (!b) return null;
    this.map.delete(id);
    this.map.set(id, b);
    return b;
  }
  set(b: EventBundle): void {
    this.map.delete(b.event.id);
    this.map.set(b.event.id, b);
    this.stamps.set(b.event.id, Date.now());
    while (this.map.size > this.limit) this.delete(this.map.keys().next().value as string);
  }
  delete(id: string): void {
    this.map.delete(id);
    this.stamps.delete(id);
  }
  /** بعد تحميل القائمة: الأحداث اللي ما عادت موجودة تطلع من الذاكرة */
  replaceAll(bundles: EventBundle[]): void {
    this.clear();
    for (const b of bundles.slice(0, this.limit).reverse()) this.set(b);
  }
  clear(): void {
    this.map.clear();
    this.stamps.clear();
  }
  get size(): number {
    return this.map.size;
  }
}

const BUNDLE_SELECT = "*, event_participants(*), budget_categories(*), expense_items(*), expense_splits(*), settlements(*), project_tasks(*)";

function fail(error: { message: string } | null, context: string): void {
  if (!error) return;
  if (/invalid api key|no api key/i.test(error.message)) {
    throw new Error(`مفتاح Supabase غير صحيح في إعدادات Vercel. المفتاح الواصل: ${keyFingerprint()}`);
  }
  const short = parseShort(error.message);
  if (short) throw new Error(shortText(short.need, short.have));
  throw new Error(`${context}: ${error.message}`);
}

/** مدة صلاحية التأكيد برسالة لتعيين رمز سري جديد. في الذاكرة فقط، وتنتهي بإغلاق الصفحة */
const RESET_WINDOW_MS = 10 * 60_000;

class SupabaseAdapter implements StorageAdapter {
  readonly mode = "cloud" as const;
  constructor(private sb: SupabaseClient) {}

  private async uid(): Promise<string | null> {
    const { data } = await this.sb.auth.getSession();
    return data.session?.user.id ?? null;
  }

  private async ensureProfile(displayName: string): Promise<Profile> {
    const { data: userData, error: userErr } = await this.sb.auth.getUser();
    fail(userErr, "تعذّر قراءة الحساب");
    const user = userData.user;
    if (!user) throw new Error("لم يتم تسجيل الدخول");
    const phone =
      authEmailToPhone(user.email) ??
      normalizePhone(user.phone ? "+" + user.phone.replace(/^\+/, "") : "") ??
      (typeof user.user_metadata?.phone === "string" ? user.user_metadata.phone : "");
    const { data: existing } = await this.sb.from("profiles").select("*").eq("id", user.id).maybeSingle();
    const metaName = typeof user.user_metadata?.display_name === "string" ? user.user_metadata.display_name.trim() : "";
    const existingName = (existing?.display_name as string | undefined)?.trim() ?? "";
    // اسم يساوي الرقم يعني أنه لم يُحفظ وقت التسجيل؛ نستعيد الاسم المكتوب في التسجيل
    const usable = (n: string) => n && !/^\+?\d+$/.test(n);
    const name = displayName.trim() || (usable(existingName) ? existingName : "") || metaName || existingName || phone;
    const { data, error } = await this.sb
      .from("profiles")
      .upsert({ id: user.id, phone_normalized: phone, display_name: name })
      .select()
      .single();
    fail(error, "تعذّر حفظ الملف الشخصي");
    return { id: data.id, phoneNormalized: data.phone_normalized, displayName: data.display_name, createdAt: data.created_at };
  }

  async getCurrentProfile(): Promise<Profile | null> {
    const id = await this.uid();
    if (!id) return null;
    const { data } = await this.sb.from("profiles").select("*").eq("id", id).maybeSingle();
    if (!data) return this.ensureProfile("");
    if (/^\+?\d+$/.test(String(data.display_name ?? "").trim())) return this.ensureProfile("");
    return { id: data.id, phoneNormalized: data.phone_normalized, displayName: data.display_name, createdAt: data.created_at };
  }

  async signUp(phone: string, password: string, displayName: string): Promise<Profile> {
    const normalized = requirePhone(phone);
    requirePassword(password);
    if (!displayName.trim()) throw new Error("اكتب اسمك ليظهر للمشاركين");
    // جلسة قديمة (مثلاً لحساب حُذف) قد تُربك التسجيل
    await this.sb.auth.signOut({ scope: "local" }).catch(() => undefined);
    const { data, error } = await this.sb.auth.signUp({
      email: phoneToAuthEmail(normalized),
      password,
      // الأرقام السعودية تؤكد الرقم برسالة قبل دخول التطبيق (طلب المالك 17 ديسمبر)
      options: { data: { phone: normalized, display_name: displayName.trim(), ...(saudiMobile(normalized) ? { verify_phone: true } : {}) } },
    });
    if (error) {
      if (/user already registered|already been registered/i.test(error.message)) throw new Error("هذا الرقم مسجّل من قبل — اختر «دخول»");
      if (/password/i.test(error.message)) throw new Error("الرمز السري ضعيف — جرّب رمزاً أطول");
      fail(error, "تعذّر إنشاء الحساب");
    }
    if (!data.session) {
      // تأكيد الإيميل مفعّل في Supabase — لازم يُطفأ لأن الإيميل وهمي
      throw new Error("إعداد ناقص في Supabase: أطفئ «Confirm email» من Authentication ← Sign In / Providers ← Email");
    }
    return this.ensureProfile(displayName);
  }

  async signIn(phone: string, password: string): Promise<Profile> {
    const normalized = requirePhone(phone);
    if (!password) throw new Error("اكتب الرمز السري");
    const { error } = await this.sb.auth.signInWithPassword({ email: phoneToAuthEmail(normalized), password });
    if (error) {
      if (/invalid login credentials/i.test(error.message)) throw new Error("رقم الجوال أو الرمز السري غير صحيح");
      fail(error, "تعذّر الدخول");
    }
    return this.ensureProfile("");
  }

  async signOut(): Promise<void> {
    this.smsProof = null;
    this.cache.clear();
    // إشعارات هذا الجهاز تخص الحساب: تُلغى قبل الخروج حتى لا تصل لمن يدخل بعده
    try { const { disablePush } = await import("./push"); if (typeof navigator !== "undefined" && "serviceWorker" in navigator) await disablePush(this.sb, true); } catch { /* لا تمنع الخروج */ }
    await this.sb.auth.signOut();
  }

  private smsProof: { user: string; at: number } | null = null;
  private async provedBySms(): Promise<boolean> {
    const p = this.smsProof;
    return !!p && Date.now() - p.at < RESET_WINDOW_MS && p.user === (await this.uid());
  }

  readonly recovery = emailRecovery(this.sb);

  /** رقم سُجّل بالرمز السري ولم يُربط: نجهّز حسابه نفسه لاستقبال الرمز، فلا ينشأ حساب ثانٍ. لا نعرف هل وُجد حساب */
  private async prepareSms(phone: string): Promise<void> {
    await this.sb.rpc("sms_login_prepare", { phone }).then(() => undefined, () => undefined);
  }

  /** الرقم على الحساب لكنه غير مؤكد: Supabase لا يعده تغييرًا، فرمزه من نوع الدخول */
  private linkBySms = false;

  readonly otp: OtpAuth = {
    send: async (phone, create, displayName) => {
      const p = saudiMobile(phone);
      if (!p) throw new OtpError("phone", "رقم الجوال غير صحيح. اكتب رقمًا سعوديًا يبدأ بـ 05.");
      if (create) await this.sb.auth.signOut({ scope: "local" }).catch(() => undefined);
      await this.prepareSms(p);
      const { error } = await this.sb.auth.signInWithOtp({
        phone: p,
        options: {
          shouldCreateUser: create,
          ...(create && displayName?.trim() ? { data: { display_name: displayName.trim(), phone: p } } : {}),
        },
      });
      if (error) throw otpError(error);
    },
    verify: async (phone, token, displayName) => {
      const p = saudiMobile(phone);
      if (!p) throw new OtpError("phone", "رقم الجوال غير صحيح. اكتب رقمًا سعوديًا يبدأ بـ 05.");
      const { data, error } = await this.sb.auth.verifyOtp({ phone: p, token, type: "sms" });
      if (error || !data.session) throw otpError(error ?? { message: "invalid token" });
      try {
        const profile = await this.ensureProfile(displayName ?? "");
        this.smsProof = { user: data.session.user.id, at: Date.now() };
        return profile;
      } catch (e) {
        // الرقم محجوز لحساب قديم بالرمز السري: لا نُبقي جلسة على حساب فارغ مكرر
        await this.sb.auth.signOut({ scope: "local" }).catch(() => undefined);
        if (e instanceof Error && /duplicate|unique|phone_normalized/i.test(e.message)) {
          throw new OtpError("no_account", "هذا الرقم له حساب بالرمز السري. ادخل بالرمز السري ثم اربط رقمك من «حسابي» ليصير الدخول برسالة.");
        }
        throw e;
      }
    },
    linkStart: async (phone) => {
      const p = saudiMobile(phone);
      if (!p) throw new OtpError("phone", "رقم الجوال غير صحيح. اكتب رقمًا سعوديًا يبدأ بـ 05.");
      // مربوط أصلاً بهذا الحساب ومؤكد: لا نطلب رمزاً ولا نصطدم بـ«مسجّل من قبل»
      const { data } = await this.sb.auth.getUser();
      const u = data.user;
      const same = !!u?.phone && "+" + u.phone.replace(/^\+/, "") === p;
      if (same && u.phone_confirmed_at) return true;
      this.linkBySms = same;
      if (same) {
        const { error } = await this.sb.auth.signInWithOtp({ phone: p, options: { shouldCreateUser: false } });
        if (error) throw otpError(error);
        return false;
      }
      let { error } = await this.sb.auth.updateUser({ phone: p });
      if (error && isAlreadyRegistered(error)) {
        // حساب رسالة مكرر فارغ بنفس الرقم يحجب الربط: نحرّر الرقم منه
        // (الدالة تتحقق أن المستدعي صاحب حساب الرمز السري وأن المكرر فارغ)
        const { error: rpcError } = await this.sb.rpc("release_duplicate_phone", { target_phone: p });
        if (!rpcError) ({ error } = await this.sb.auth.updateUser({ phone: p }));
        else if (/duplicate has data/i.test(rpcError.message)) {
          throw new OtpError("no_account", "هذا الرقم مربوط بحساب آخر فيه بيانات. تواصل معنا لدمج الحسابين.");
        }
      }
      if (error) {
        if (isAlreadyRegistered(error)) throw new OtpError("no_account", "هذا الرقم مربوط بحساب آخر. تواصل معنا لدمج الحسابين.");
        throw otpError(error);
      }
      return false;
    },
    linkVerify: async (phone, token) => {
      const p = saudiMobile(phone);
      if (!p) throw new OtpError("phone", "رقم الجوال غير صحيح. اكتب رقمًا سعوديًا يبدأ بـ 05.");
      const { error } = await this.sb.auth.verifyOtp({ phone: p, token, type: this.linkBySms ? "sms" : "phone_change" });
      if (error) throw otpError(error);
      // أثبت الرمز السري والرقم معًا، فلا حاجة لسؤاله عن الرمز القديم
      if (this.linkBySms) await this.sb.rpc("sms_login_settle", { new_pin: null }).then(() => undefined, () => undefined);
      this.linkBySms = false;
    },
    confirmStart: async () => {
      const { data } = await this.sb.auth.getUser();
      const u = data.user;
      if (!u?.phone || !u.phone_confirmed_at) throw new OtpError("no_account", "اربط رقم جوالك بالحساب أولًا.");
      const { error } = await this.sb.auth.signInWithOtp({ phone: "+" + u.phone.replace(/^\+/, ""), options: { shouldCreateUser: false } });
      if (error) throw otpError(error);
    },
    confirmVerify: async (token) => {
      const { data: before } = await this.sb.auth.getUser();
      const u = before.user;
      if (!u?.phone) throw new OtpError("no_account", "اربط رقم جوالك بالحساب أولًا.");
      const { data, error } = await this.sb.auth.verifyOtp({ phone: "+" + u.phone.replace(/^\+/, ""), token, type: "sms" });
      if (error) throw otpError(error);
      // الرمز يفتح جلسة لصاحب الرقم: نتأكد أنه نفس الحساب
      if (data.user?.id !== u.id) throw new OtpError("unknown", "الرقم لا يخص هذا الحساب.");
      this.smsProof = { user: u.id, at: Date.now() };
    },
    resetReady: () => this.provedBySms(),
    resetPassword: async (next) => {
      requirePassword(next);
      if (!(await this.provedBySms())) throw new Error("انتهت مهلة التأكيد. اطلب رمز تحقق جديدًا.");
      const { data } = await this.sb.auth.getUser();
      if (!data.user?.email) throw new Error("حسابك يدخل برسالة فقط، ولا يستخدم رمزًا سريًا.");
      const { error } = await this.sb.auth.updateUser({ password: next });
      if (error) {
        if (/different|same/i.test(error.message)) throw new Error("الرمز الجديد لازم يختلف عن الحالي");
        fail(error, "تعذّر تغيير الرمز السري");
      }
      this.smsProof = null;
    },
    linkedPhone: async () => {
      const { data } = await this.sb.auth.getUser();
      const ph = data.user?.phone;
      return ph && data.user?.phone_confirmed_at ? "+" + ph.replace(/^\+/, "") : null;
    },
    needsVerify: async () => {
      const { data } = await this.sb.auth.getUser();
      const u = data.user;
      return !!u && u.user_metadata?.verify_phone === true && !u.phone_confirmed_at;
    },
    needsPinChoice: async () => {
      const { data } = await this.sb.auth.getUser();
      const u = data.user;
      if (!u?.phone_confirmed_at || u.app_metadata?.sms_first !== true) return false;
      const token = (await this.sb.auth.getSession()).data.session?.access_token;
      return !!token && openedBySms(token);
    },
    choosePin: async (next) => {
      if (next !== null) requirePassword(next);
      const { data, error } = await this.sb.rpc("sms_login_settle", { new_pin: next });
      if (error) fail(error, "تعذّر حفظ الرمز السري");
      if (data === "bad_pin") throw new Error("الرمز السري طويل جدًا. اختر رمزًا أقصر.");
    },
  };

  async deleteAccount(): Promise<void> {
    const { error } = await this.sb.rpc("delete_my_account");
    if (error) {
      if (error.code === "PGRST202" || /could not find the function/i.test(error.message)) throw new Error("حذف الحساب غير متاح بعد. تواصل معنا وسنحذفه لك.");
      fail(error, "تعذّر حذف الحساب");
    }
    this.cache.clear();
    await this.sb.auth.signOut({ scope: "local" }).catch(() => undefined);
  }

  async changePassword(current: string, next: string): Promise<void> {
    requirePassword(next);
    if (current === next) throw new Error("الرمز الجديد لازم يختلف عن الحالي");
    const { data: userData } = await this.sb.auth.getUser();
    const email = userData.user?.email;
    if (!email) throw new Error("لم يتم تسجيل الدخول");
    // تحقق من الرمز الحالي قبل التغيير
    const { error: checkErr } = await this.sb.auth.signInWithPassword({ email, password: current });
    if (checkErr) throw new Error("الرمز الحالي غير صحيح");
    const { error } = await this.sb.auth.updateUser({ password: next });
    if (error) {
      if (/different|same/i.test(error.message)) throw new Error("الرمز الجديد لازم يختلف عن الحالي");
      fail(error, "تعذّر تغيير الرمز السري");
    }
  }

  async isAdmin(): Promise<boolean> {
    const { data, error } = await this.sb.rpc("is_app_admin");
    return !error && data === true;
  }

  async adminResetPassword(phone: string, newPassword: string): Promise<void> {
    requirePassword(newPassword);
    const { error } = await this.sb.rpc("admin_reset_password", { target_phone: phone, new_password: newPassword });
    if (error) {
      if (/not allowed/i.test(error.message)) throw new Error("هذه العملية للأدمن فقط");
      if (/user not found/i.test(error.message)) throw new Error("ما لقيت حساب بهذا الرقم");
      if (/could not find the function/i.test(error.message)) throw new Error("إعادة تعيين الرمز غير مفعّلة بعد في قاعدة البيانات");
      fail(error, "تعذّر إعادة تعيين الرمز");
    }
  }

  async adminCreateUser(phone: string, displayName: string, password: string): Promise<void> {
    const normalized = requirePhone(phone);
    requirePassword(password);
    if (!displayName.trim()) throw new Error("اكتب اسم المستخدم");
    const { error } = await this.sb.rpc("admin_create_user", { target_phone: normalized, display_name: displayName.trim(), new_password: password });
    if (error) {
      if (/not allowed/i.test(error.message)) throw new Error("هذه العملية للأدمن فقط");
      if (/already exists/i.test(error.message)) throw new Error("هذا الرقم مسجّل من قبل");
      if (/could not find the function/i.test(error.message)) throw new Error("إنشاء المستخدمين غير مفعّل بعد في قاعدة البيانات");
      fail(error, "تعذّر إنشاء المستخدم");
    }
  }

  async adminActivateUser(phone: string): Promise<void> {
    const { error } = await this.sb.rpc("admin_activate_user", { target_phone: phone });
    if (error) {
      if (/not allowed/i.test(error.message)) throw new Error("هذه العملية للأدمن فقط");
      if (/user not found/i.test(error.message)) throw new Error("ما لقيت حساب بهذا الرقم");
      if (/could not find the function/i.test(error.message)) throw new Error("التفعيل غير مفعّل بعد في قاعدة البيانات");
      fail(error, "تعذّر تفعيل المستخدم");
    }
  }

  async adminDeleteUser(phone: string): Promise<void> {
    const { error } = await this.sb.rpc("admin_delete_user", { target_phone: phone });
    if (error) {
      if (/not allowed/i.test(error.message)) throw new Error("هذه العملية للأدمن فقط");
      if (/user not found/i.test(error.message)) throw new Error("ما لقيت حساب بهذا الرقم");
      if (/cannot delete yourself/i.test(error.message)) throw new Error("ما تقدر تحذف حسابك من هنا");
      if (/cannot delete an admin/i.test(error.message)) throw new Error("ما تقدر تحذف حساب أدمن");
      if (/could not find the function/i.test(error.message)) throw new Error("حذف المستخدمين غير مفعّل بعد في قاعدة البيانات");
      fail(error, "تعذّر حذف المستخدم");
    }
  }

  async adminOverview(): Promise<AdminOverview> {
    const { data, error } = await this.sb.rpc("admin_overview");
    if (error) {
      if (/not allowed|permission/i.test(error.message)) throw new Error("هذه الصفحة للأدمن فقط");
      fail(error, "تعذّر تحميل لوحة الأدمن");
    }
    const d = data as { totals: AdminOverview["totals"]; users: Record<string, unknown>[] };
    return {
      totals: d.totals,
      users: d.users.map((u) => ({
        displayName: String(u.display_name ?? ""),
        phone: String(u.phone ?? ""),
        createdAt: String(u.created_at ?? ""),
        eventsOwned: Number(u.events_owned ?? 0),
        eventsJoined: Number(u.events_joined ?? 0),
        lastActivity: (u.last_activity as string | null) ?? null,
      })),
    };
  }

  async updateDisplayName(name: string): Promise<Profile> {
    return this.ensureProfile(name);
  }

  // ذاكرة مؤقتة صغيرة للأحداث: تمتلئ من القائمة والفتح والحفظ، وتفرّغ نفسها تلقائياً
  private cache = new BundleCache();

  async listEvents(profile: Profile): Promise<EventSummary[]> {
    const { data, error } = await this.sb.from("events").select(BUNDLE_SELECT).order("updated_at", { ascending: false });
    fail(error, "تعذّر تحميل الأحداث");
    const bundles = (data as Row[]).map(rowsToBundle);
    this.cache.replaceAll(bundles);
    return bundles.map((b) => summarize(b, profile));
  }

  async getBundle(eventId: string): Promise<EventBundle | null> {
    const { data, error } = await this.sb.from("events").select(BUNDLE_SELECT).eq("id", eventId).maybeSingle();
    fail(error, "تعذّر تحميل الحدث");
    if (!data) {
      this.cache.delete(eventId);
      return null;
    }
    const b = rowsToBundle(data as Row);
    this.cache.set(b);
    return b;
  }

  peekBundle(eventId: string): EventBundle | null {
    return this.cache.get(eventId);
  }

  bundleLoadedAt(eventId: string): number | undefined {
    return this.cache.loadedAt(eventId);
  }

  /** حذف بمعرّفات معلومة فقط. الحذف بـ«كل ما ليس في قائمتي» يمسح ما أضافه جهاز آخر بعد قراءتنا */
  private async deleteIds(table: string, eventId: string, ids: string[], column = "id"): Promise<void> {
    for (let i = 0; i < ids.length; i += 100) {
      const { error } = await this.sb.from(table).delete().eq("event_id", eventId).in(column, ids.slice(i, i + 100));
      fail(error, `تعذّر تحديث ${table}`);
    }
  }

  async saveBundle(bundle: EventBundle, seen?: EventBundle | null): Promise<void> {
    const known = seen ?? this.cache.get(bundle.event.id);
    // سجلات الدخل تُكتب صفوفًا بين البنود (lib/income.ts)
    const packed = (b: EventBundle | null | undefined) => (b ? packIncome(b) : null);
    const plan = saveDiff(packIncome(bundle), packed(seen), packed(known));
    const { event, participants } = bundle;
    const uid = await this.uid();
    if (!uid) throw new Error("انتهى تسجيل الدخول. سجّل دخولك مرة ثانية عشان ينحفظ.");
    const run = async (p: PromiseLike<{ error: { message: string } | null }>, context: string) => fail((await p).error, context);

    // الحفظ على مراحل، وكل ما لا يعتمد على غيره يُرسل في نفس اللحظة بدل واحد ورا الثاني
    // 1) الحدث: المالك يستخدم upsert، والعضو يستخدم update فقط (سياسات RLS)
    // قبل ترحيل الحجوزات (202612190004) ما فيه عمود trip_bookings: نحفظ الباقي ونبلّغ في الآخر
    let bookingsPending = false;
    const saveEvent = async (row: Row) => {
      if (event.ownerId === uid) return (await this.sb.from("events").upsert(row)).error;
      const { owner_id: _owner, ...rest } = row;
      return (await this.sb.from("events").update(rest).eq("id", event.id)).error;
    };
    let eventError = await saveEvent(eventToRow(event));
    if (eventError && "trip_bookings" in eventToRow(event) && /trip_bookings/.test(eventError.message)) {
      const { trip_bookings: _b, ...without } = eventToRow(event);
      eventError = await saveEvent(without);
      bookingsPending = !eventError;
    }
    fail(eventError, "تعذّر حفظ الحدث");

    // 2) المشاركون والتصنيفات معاً
    await Promise.all([
      plan.participants.write.length ? run(this.sb.from("event_participants").upsert(plan.participants.write.map(participantToRow)), "تعذّر حفظ المشاركين") : null,
      plan.categories.write.length ? run(this.sb.from("budget_categories").upsert(plan.categories.write.map(categoryToRow)), "تعذّر حفظ التصنيفات") : null,
    ]);

    // 3) البنود
    // بنود قليلة قرأناها قبل لحظات: نرسل الأعمدة المتغيرة وحدها، فلا نمسح حقلًا عدّله جهاز آخر في اللحظة نفسها
    const before = new Map((packed(seen)?.items ?? []).map((i) => [i.id, i]));
    const edited = plan.items.write.filter((i) => before.has(i.id));
    const byColumn = edited.length > 0 && edited.length <= 5 ? edited : [];
    const gone: ExpenseItem[] = [];
    await Promise.all(byColumn.map(async (i) => {
      const patch = rowPatch(itemToRow(before.get(i.id)!), itemToRow(i));
      if (!Object.keys(patch).length) return; // تغيّر المستبعدون فقط، ومكانهم جدول الحصص
      const { data, error } = await this.sb.from("expense_items").update(patch).eq("id", i.id).eq("event_id", event.id).select("id");
      fail(error, "تعذّر حفظ البنود");
      if (!data?.length) gone.push(i); // حذفه جهاز آخر الآن: يعود بتعديلي كما في الدمج
    }));
    const whole = [...plan.items.write.filter((i) => !byColumn.includes(i)), ...gone];
    if (whole.length) await run(this.sb.from("expense_items").upsert(whole.map(itemToRow)), "تعذّر حفظ البنود");

    // 4) ثلاث سلاسل مستقلة معاً: البنود المحذوفة، الحصص، التحويلات
    const splitRows = plan.items.write.flatMap((i) =>
      i.excludedParticipantIds
        .filter((pid) => participants.some((p) => p.id === pid))
        .map((pid) => ({ event_id: event.id, item_id: i.id, participant_id: pid, included: false })),
    );
    await Promise.all([
      (async () => {
        await this.deleteIds("expense_items", event.id, plan.items.remove);
        if (event.type === "project") await this.deleteIds("budget_categories", event.id, plan.categories.remove);
      })(),
      (async () => {
        await this.deleteIds("expense_splits", event.id, plan.items.write.map((i) => i.id), "item_id");
        if (splitRows.length) await run(this.sb.from("expense_splits").insert(splitRows), "تعذّر حفظ الحصص");
      })(),
      (async () => {
        if (plan.settlements.write.length) await run(this.sb.from("settlements").upsert(plan.settlements.write.map(settlementToRow)), "تعذّر حفظ التحويلات");
        await this.deleteIds("settlements", event.id, plan.settlements.remove);
        // جهازان سجّلا التحويل نفسه في اللحظة نفسها: نقرأ بعد الكتابة ونُبقي صاحب المعرّف الأصغر، فيتفق الجهازان
        const old = new Set(seen?.settlements.map((x) => x.id));
        const added = seen ? plan.settlements.write.filter((x) => !old.has(x.id)) : [];
        if (added.length) {
          const { data } = await this.sb.from("settlements").select("*").eq("event_id", event.id);
          const mineIds = new Set(added.map((x) => x.id));
          const others = ((data as Row[] | null) ?? []).map(rowToSettlement).filter((x) => !old.has(x.id) && !mineIds.has(x.id));
          await this.deleteIds("settlements", event.id, added.flatMap((m) => { const t = others.find((o) => sameTransfer(m, o)); return t ? [m.id > t.id ? m.id : t.id] : []; }));
        }
      })(),
    ]);

    // 5) حذف المشاركين المحذوفين أخيراً
    await this.deleteIds("event_participants", event.id, plan.participants.remove);
    if (bookingsPending) {
      // الحجوزات ما انحفظت: نرجعها من النسخة المحلية ونبلّغ الواجهة بدل ما نفشل الحفظ كله
      const { bookings: _b, ...plain } = event;
      this.cache.set({ ...bundle, event: plain });
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(BOOKINGS_PENDING_EVENT));
      return;
    }
    this.cache.set(bundle);
  }

  async deleteEvent(eventId: string): Promise<void> {
    fail((await this.sb.from("events").delete().eq("id", eventId)).error, "تعذّر حذف الحدث");
    this.cache.delete(eventId);
  }

  async saveTask(task:ProjectTask,expected?:string|null):Promise<ProjectTask>{
    const table=this.sb.from("project_tasks");
    const op=expected===null?table.insert(taskToRow(task)):table.update(taskToRow(task)).eq("event_id",task.eventId).eq("id",task.id).eq("updated_at",expected??task.updatedAt);
    const {data,error}=await op.select("*").maybeSingle();
    fail(error,"تعذّر حفظ المهمة");
    if(!data)throw Error("تغيّرت المهمة أو الصلاحيات. أعد فتح المشروع قبل المحاولة.");
    this.cache.delete(task.eventId);
    return rowToTask(data);
  }

  async deleteTask(eventId:string,taskId:string,expected?:string):Promise<void>{
    const op=this.sb.from("project_tasks").delete().eq("event_id",eventId).eq("id",taskId);
    const {data,error}=await (expected?op.eq("updated_at",expected):op).select("id").maybeSingle();
    fail(error,"تعذّر حذف المهمة");
    if(!data)throw Error("لم يتم الحذف. راجع آخر نسخة من المهمة.");
    this.cache.delete(eventId);
  }

  async listMyTasks(profile: Profile): Promise<MyTask[]> {
    const { data, error } = await this.sb.from("events").select(BUNDLE_SELECT).eq("type", "project").is("archived_at", null);
    fail(error, "تعذّر تحميل مهامي");
    return myTasksFromBundles((data as Row[]).map(rowsToBundle), profile);
  }

  async setArchived(eventId: string, archived: boolean): Promise<void> {
    fail((await this.sb.from("events").update({ archived_at: archived ? nowIso() : null }).eq("id", eventId)).error, archived ? "تعذّر إخفاء الحدث" : "تعذّر إرجاع الحدث");
  }

  async searchContacts(query: string, profile: Profile): Promise<ContactResult[]> {
    const q = query.trim();
    if (!q) return [];
    const phone = looksLikePhone(q) ? normalizePhone(q) : null;
    const { data, error } = await this.sb.rpc("search_profiles", { q: phone ?? q });
    fail(error, "تعذّر البحث");
    return ((data as Row[] | null) ?? [])
      .filter((r) => r.id !== profile.id)
      .map((r) => ({ profileId: String(r.id), displayName: String(r.display_name), phoneNormalized: str(r.phone_normalized), linkable: r.linkable !== false }));
  }

  async getSharedBundle(token: string): Promise<EventBundle | null> {
    const { data, error } = await this.sb.rpc("get_shared_event", { token });
    fail(error, "تعذّر تحميل رابط المشاركة");
    return data ? rowsToBundle(data as Row) : null;
  }

  async matchSharedParticipant(token: string, phoneInput: string): Promise<string | null> {
    const phone = normalizePhone(phoneInput);
    if (!phone) return null;
    const { data, error } = await this.sb.rpc("match_shared_participant", { token, phone });
    fail(error, "تعذّر البحث عن الرقم");
    return (data as string | null) ?? null;
  }

  async sharedSaveItem(token: string, item: ExpenseItem): Promise<void> {
    const { error } = await this.sb.rpc("shared_upsert_item", {
      token,
      item: itemToRow(item),
      excluded_ids: item.excludedParticipantIds,
    });
    fail(error, "تعذّر حفظ البند");
  }

  async sharedDeleteItem(token: string, itemId: string): Promise<void> {
    const { error } = await this.sb.rpc("shared_delete_item", { token, target: itemId });
    fail(error, "تعذّر حذف البند");
  }
}

// ============================================================

let adapter: StorageAdapter | null = null;

/** يعيد طبقة التخزين المناسبة تلقائياً */
/** تخزين وضع التجربة: يجهّز البيانات النموذجية عند أول استخدام */
export function getDemoStorage(): StorageAdapter {
  seedDemo(window.localStorage);
  return new LocalAdapter(DEMO_KEY, true);
}

export function exitDemo(): void {
  clearDemo(window.localStorage);
}

export function getStorage(): StorageAdapter {
  if (!adapter) {
    const sb = getSupabase();
    adapter = sb ? new SupabaseAdapter(sb) : new LocalAdapter();
  }
  return adapter;
}
