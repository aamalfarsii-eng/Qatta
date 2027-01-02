// ============================================================
// أنواع البيانات المحاسبية: الأحداث، المشاركون، البنود، القطة
// ============================================================

import type { ProjectRole, ProjectSection, ProjectTask } from "./project.ts";

export type CurrencyCode = string; // ISO 4217 مثل SAR, USD, EUR

export type EventType = "trip" | "party" | "birthday" | "occasion" | "project" | "monthly";
export type BudgetMode = "top_down" | "bottom_up";
export type ItemStatus = "planned" | "booked" | "paid";
export type CategoryKey = "transport" | "lodging" | "activities" | "food" | "supplies" | `custom-${string}`;
export type SharePermission = "read" | "edit";

/** الملف الشخصي — مرتبط برقم الجوال المطبّع (E.164) */
export interface Profile {
  id: string;
  phoneNormalized: string; // مثال: +966501234567
  displayName: string;
  createdAt: string;
}

/** مشارك في حدث — قد يكون مرتبطاً بملف شخصي أو ضيفاً بالاسم/الجوال فقط */
export interface Participant {
  id: string;
  eventId: string;
  profileId: string | null;
  displayName: string;
  phoneNormalized: string | null;
  /** الوزن / عدد الحصص: 1 للفرد، 2 أو 3 للعائلة */
  weight: number;
  createdAt: string;
  /** القطة الشهرية: أول شهر يشارك فيه (YYYY-MM). فارغ = من البداية */
  activeFrom?: string | null;
  /** القطة الشهرية: آخر شهر يشارك فيه (YYYY-MM). فارغ = مستمر */
  activeTo?: string | null;
  /** القطة الشهرية: تغييرات الحصة بالشهور. كل خطوة تسري من شهرها وما بعده، وما قبلها يبقى كما هو */
  weightHistory?: WeightStep[] | null;
  /** المشاريع: دور العضو. فارغ = مدير (كما كان قبل الأدوار) */
  projectRole?: ProjectRole | null;
  /** صلاحية المشارك: تعديل (الافتراضي) أو مشاهدة فقط. يحددها صاحب الحدث */
  access?: ParticipantAccess;
  /** حُذف من قائمة المشاركين لكنه باقٍ في الحسابات لأن له مبالغ مسجلة (مدفوعات أو تحويلات) */
  removedAt?: string | null;
}

export type ParticipantAccess = "edit" | "view";

/** حصة تسري من شهر معيّن (YYYY-MM) */
export interface WeightStep {
  from: string;
  weight: number;
}

/** تخصيص الميزانية لكل تصنيف (يستخدم في نمط الميزانية الكلية) */
export interface BudgetCategory {
  id: string;
  eventId: string;
  key: CategoryKey;
  name: string;
  /** المبلغ المخصص بالعملة الأساسية للحدث */
  allocatedAmount: number;
}

export interface ExpenseItem {
  contractId?: string | null;
  phaseId?: string | null;
  /** القطة الشهرية: الشهر الذي ينتمي له البند (YYYY-MM) */
  monthKey?: string | null;
  /** القطة الشهرية: يُقترح تلقائياً في الشهر التالي */
  recurring?: boolean;
  id: string;
  eventId: string;
  title: string;
  vendor: string | null;
  categoryKey: CategoryKey;
  status: ItemStatus;
  /** عملة البند */
  currency: CurrencyCode;
  /** كم وحدة من العملة الأساسية تساوي وحدة واحدة من عملة البند (وقت الدفع) */
  exchangeRate: number;
  /** التكلفة المخططة بعملة البند */
  plannedAmount: number;
  /** التكلفة الفعلية بعملة البند (null = لم تُدفع/تُحدد بعد) */
  actualAmount: number | null;
  /** من دفع المبلغ الفعلي */
  paidByParticipantId: string | null;
  /** تاريخ الاستحقاق (YYYY-MM-DD) لجدولة الدفعات */
  dueDate: string | null;
  /** المشاركون المستبعدون من هذا البند */
  excludedParticipantIds: string[];
  /** طريقة تقسيم البند. غيابها = بالأوزان كما كان */
  splitRule?: ItemSplitRule | null;
  /** عدة دافعين للبند بمبالغ بعملة البند. غيابها = paidByParticipantId وحده دفع كامل المبلغ */
  payers?: ItemPayer[] | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

/** weight: بالأوزان. amount: مبالغ محددة بعملة البند. percent: نسب مئوية مجموعها 100 */
export type SplitMode = "weight" | "amount" | "percent";
export interface ItemSplitRule {
  mode: SplitMode;
  /** معرّف المشارك ← المبلغ أو النسبة. المستبعدون لا يدخلون */
  shares: Record<string, number>;
  /** الرحلات: قسّم بالأوزان × أيام حضور كل مشارك داخل هذه الفترة (YYYY-MM-DD) */
  byDays?: { from: string; to: string } | null;
}
export interface ItemPayer {
  participantId: string;
  /** بعملة البند */
  amount: number;
}

/** حصة مشارك في بند (مشتقة من الأوزان والاستبعاد) */
export interface ExpenseSplit {
  itemId: string;
  participantId: string;
  included: boolean;
  amountBase: number;
}

/** تحويل تم تنفيذه لتسوية القطة */
export interface Settlement {
  id: string;
  eventId: string;
  fromParticipantId: string;
  toParticipantId: string;
  /** بالعملة الأساسية */
  amount: number;
  completedAt: string;
  /** القطة الشهرية: الشهر الذي تمت فيه التسوية (YYYY-MM) */
  monthKey?: string | null;
  /** تأكيد المستلم. غيابه = سُجل قبل ميزة التأكيد ويُعامل كمؤكد */
  confirmation?: "pending" | "confirmed" | null;
  confirmedAt?: string | null;
  /** مسار إثبات التحويل في التخزين الخاص */
  proofPath?: string | null;
  note?: string | null;
}

export interface ProjectPhase {
  progressWeight?: number;
  /** ميزانية المرحلة بالعملة الأساسية (اختياري؛ تُقارن بالمخطط والمدفوع في بنودها) */
  budget?: number | null;
  id: string;
  title: string;
  status: "pending" | "active" | "done" | "paused";
  /** سبب التوقف عند اختيار «متوقفة» */
  pauseReason?: string | null;
  /** أقسام المرحلة (الكهرباء، السباكة…) */
  sections?: ProjectSection[];
  startDate?: string | null;
  endDate?: string | null;
  notes?: string | null;
}

/** شهر في القطة الشهرية */
export interface QattaMonth {
  /** YYYY-MM */
  key: string;
  status: "open" | "closed";
  closedAt: string | null;
  closedBy: string | null;
  reopenedAt?: string | null;
  reopenedBy?: string | null;
}

/** حجز في رحلة: طيران أو فندق أو تذكرة أو سيارة. التواريخ محلية YYYY-MM-DD والوقت HH:MM اختياري */
export type BookingKind = "flight" | "hotel" | "ticket" | "car" | "other";
/** مسار واحد من تذكرة طيران فيها أكثر من مسار */
export interface BookingLeg {
  fromCity: string | null;
  city: string;
  startDate: string;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  flightNumber: string | null;
}

/** تعديل على سعر الحجز (تغيير الحجز أو رسوم تعديل)، بعملة البند المرتبط */
export interface BookingChange {
  at: string;
  from: number;
  to: number;
  note: string | null;
}

export interface Booking {
  /** سجل تعديلات السعر بعد الحجز */
  changes?: BookingChange[] | null;
  /** تذكرة طيران بأكثر من مسار: حجز واحد وسعر واحد، وكل مسار يظهر بتاريخه في يومية الرحلة */
  legs?: BookingLeg[] | null;
  id: string;
  kind: BookingKind;
  title: string;
  /** المدينة (للفندق: مدينة الإقامة، وللطيران: مدينة الوصول) */
  city: string;
  /** للطيران: مدينة المغادرة */
  fromCity?: string | null;
  startDate: string;
  startTime?: string | null;
  endDate?: string | null;
  endTime?: string | null;
  /** رقم الحجز أو التأكيد */
  confirmation?: string | null;
  provider?: string | null;
  notes?: string | null;
  /** صورة مستند الحجز (مسار في مخزن الحدث، أو صورة مصغرة محليًا) */
  attachment?: string | null;
  /** البند المرتبط في الميزانية */
  itemId?: string | null;
}

export interface BudgetEvent {
  /** الرحلات: الحجوزات والمدن */
  bookings?: Booking[];
  phases?: ProjectPhase[];
  /** أُخفي باليد قبل إلغاء الأرشيف (null أو غير موجود = ظاهر). لا يُكتب من جديد، ويُمسح عند الإرجاع */
  archivedAt?: string | null;
  /** القطة الشهرية: الشهور بترتيبها */
  months?: QattaMonth[];
  id: string;
  ownerId: string;
  name: string;
  type: EventType;
  baseCurrency: CurrencyCode;
  startDate: string | null;
  endDate: string | null;
  budgetMode: BudgetMode;
  /** الميزانية الكلية (نمط Top-Down) بالعملة الأساسية */
  totalBudget: number;
  /** نسبة صندوق الطوارئ (مثل 10 = 10%) */
  contingencyPercent: number;
  shareToken: string;
  sharePermission: SharePermission;
  createdAt: string;
  updatedAt: string;
}

/** كل بيانات حدث واحد كوحدة حفظ واحدة */
export interface EventBundle {
  event: BudgetEvent;
  participants: Participant[];
  categories: BudgetCategory[];
  items: ExpenseItem[];
  settlements: Settlement[];
  /** المشروع القائم: سجلات الدخل. وجودها (ولو فارغة) يفعّل حساب الدخل والمصاريف. راجع lib/income.ts */
  income?: ExpenseItem[];
  /** مشروع بدأ بناءً ثم صار له دخل: وقت آخر بند قبل التحويل. البنود حتى هذا الوقت كلفة بناء لا مصاريف تشغيل */
  incomeSince?: string;
  /** المشاريع: المهام */
  tasks?: ProjectTask[];
  /**
   * القطة الشهرية (للعرض فقط، لا يُحفظ): الرصيد المنقول من الشهور السابقة لكل مشارك.
   * موجب = له، سالب = عليه.
   */
  carry?: Record<string, number>;
  /** View only. Never persist prior expenses in a later month. */
  carryIssues?: {id:string;title:string}[];
}

/** لوحة الأدمن (الوضع السحابي فقط) */
export interface AdminUserRow {
  displayName: string;
  phone: string;
  createdAt: string;
  eventsOwned: number;
  eventsJoined: number;
  lastActivity: string | null;
}
export interface AdminOverview {
  totals: { users: number; events: number; items: number; participants: number };
  users: AdminUserRow[];
}

export interface EventSummary {
  projectStats?: {progress:number;late:number;review:number;restricted:boolean;mine:import("./project").MyTask[]};
  id: string;
  name: string;
  type: EventType;
  baseCurrency: CurrencyCode;
  startDate: string | null;
  endDate: string | null;
  participantCount: number;
  plannedTotal: number;
  actualTotal: number;
  updatedAt: string;
  isOwner: boolean;
  archivedAt: string | null;
  /** المشروع القائم: دخل ومصاريف هذا الشهر، والصافي منذ البداية */
  running?: { income: number; expenses: number; net: number; totalNet: number };
  /** أرقام الفواتير المسجلة في بنوده */
  billIds?: string[];
  /** الفواتير نفسها كما سُجّلت هنا، لتقرير الفواتير */
  bills?: { id: string; vendor: string; date: string | null; total: number; what: string }[];
  /** تحويلات باقية لتسوية حدث فات موعده */
  unsettled?: number;
  /** أقل عدد من التحويلات يصفّي القطة الآن */
  moves?: number;
  /** أقرب الدفعات القادمة بموعد صريح */
  pays?: { title: string; amount: number; date: string }[];
  /** دفعات متأخرة أو خلال 7 أيام (للتنبيهات) */
  due?: { overdue: number; soon: number; amount: number; next: string | null };
}

// ---------- مخرجات المحرك المحاسبي ----------

export interface BudgetTotals {
  /** مجموع المخطط من البنود (بالعملة الأساسية) */
  itemsPlanned: number;
  /** الميزانية المخططة الأساسية حسب النمط (قبل الاحتياطي) */
  plannedBase: number;
  contingencyAmount: number;
  /** المخطط شامل الاحتياطي */
  plannedWithContingency: number;
  actualTotal: number;
  /** الفعلي - المخطط شامل الاحتياطي */
  variance: number;
  /** نسبة الانحراف % (null إذا كان المخطط صفراً) */
  variancePercent: number | null;
  /** إجمالي الحصص (مجموع الأوزان) */
  totalWeight: number;
  /** متوسط نصيب الحصة الواحدة من الفعلي */
  perShareActual: number;
  /** متوسط نصيب الحصة الواحدة من المخطط شامل الاحتياطي */
  perSharePlanned: number;
  /** المتبقي من الميزانية المخططة */
  remainingBudget: number;
}

export interface CategoryBreakdown {
  key: CategoryKey;
  name: string;
  allocated: number;
  planned: number;
  actual: number;
  variance: number;
}

export interface ParticipantBalance {
  participantId: string;
  displayName: string;
  paid: number;
  owed: number;
  settledOut: number;
  settledIn: number;
  /** القطة الشهرية: رصيد منقول من الشهور السابقة */
  carried: number;
  /** موجب = له مستحقات، سالب = عليه */
  net: number;
}

export interface Transfer {
  fromParticipantId: string;
  toParticipantId: string;
  amount: number;
}

export interface PaymentMilestone {
  itemId: string;
  title: string;
  dueDate: string | null;
  remainingBase: number;
  monthsLeft: number;
  monthlyInstallment: number;
  overdue: boolean;
}

// ---------- الاستيراد الذكي ----------

export interface ParsedExpense {
  vendor: string | null;
  title: string | null;
  date: string | null; // YYYY-MM-DD
  currency: CurrencyCode | null;
  amount: number | null;
  categoryKey: CategoryKey | null;
  confidence: "low" | "medium" | "high";
  source: "ai" | "local";
  rawTextPreview?: string;
}

// ---------- مساعد التخطيط ----------

export type ScenarioKey = "economy" | "balanced" | "comfort";

export interface PlannerScenarioLine {
  categoryKey: CategoryKey;
  title: string;
  amount: number;
}

export interface PlannerScenario {
  key: ScenarioKey;
  label: string;
  description: string;
  total: number;
  perDay: number;
  perShare: number;
  lines: PlannerScenarioLine[];
}

// ---------- ثوابت العرض ----------

export const CATEGORY_LABELS: Record<CategoryKey, string> = {
  transport: "طيران ومواصلات",
  lodging: "فنادق وإقامة",
  activities: "فعاليات وتذاكر",
  food: "مطاعم وضيافة",
  supplies: "تجهيزات وأخرى",
};

export const CATEGORY_ICONS: Record<CategoryKey, string> = {
  transport: "✈️",
  lodging: "🏨",
  activities: "🎟️",
  food: "🍽️",
  supplies: "🎁",
};

export const CATEGORY_KEYS: CategoryKey[] = ["transport", "lodging", "activities", "food", "supplies"];

export const STATUS_LABELS: Record<ItemStatus, string> = {
  planned: "مخطط",
  booked: "محجوز",
  paid: "مدفوع",
};

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  trip: "سفرة",
  party: "حفلة",
  birthday: "عيد ميلاد",
  occasion: "مناسبة عامة",
  project: "مشروع",
  monthly: "مصروف مشترك",
};

export const EVENT_TYPE_ICONS: Record<EventType, string> = {
  trip: "🧳",
  party: "🎉",
  birthday: "🎂",
  occasion: "📅",
  project: "▦",
  monthly: "🗓️",
};

export const SUPPORTED_CURRENCIES: CurrencyCode[] = [
  "SAR", "USD", "EUR", "CHF", "GBP", "AED", "KWD", "QAR", "BHD", "OMR", "EGP", "TRY", "JPY",
  // عملات سفر شائعة يدعمها مصدر أسعار الصرف
  "CAD", "AUD", "CNY", "INR", "MYR", "IDR", "THB", "SGD", "HKD", "KRW", "PHP", "ZAR",
];

/** أسعار صرف تقريبية مقابل الريال السعودي كقيم افتراضية قابلة للتعديل */
export const DEFAULT_RATES_TO_SAR: Record<string, number> = {
  SAR: 1, USD: 3.75, EUR: 4.05, CHF: 4.25, GBP: 4.75, AED: 1.02, KWD: 12.2,
  QAR: 1.03, BHD: 9.95, OMR: 9.74, EGP: 0.077, TRY: 0.11, JPY: 0.025,
  // تقريبية، تُستخدم بس لو تعذّر جلب السعر الحي، والمستخدم يقدر يعدّلها
  CAD: 2.7, AUD: 2.45, CNY: 0.52, INR: 0.044, MYR: 0.85, IDR: 0.00023, THB: 0.11, SGD: 2.85, HKD: 0.48, KRW: 0.0027, PHP: 0.064, ZAR: 0.21,
};
