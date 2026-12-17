// ============================================================
// التخطيط الشهري للبيت: الدخل والمصاريف والجيوب والخزينة،
// مشتركة بين أفراد العائلة بأدوار.
// كل المبالغ بعملة الخطة (عملة واحدة للبيت).
// ============================================================

/** مدير الميزانية: كل شيء. عضو: يضيف دخله ومصاريفه. مشاهد: يقرأ فقط */
export type MemberRole = "manager" | "member" | "viewer";

/** دخل، مصروف ثابت يتكرر، مصروف متغير بسقف */
export type LineKind = "income" | "fixed" | "variable";

export type PocketKind = "treasury" | "emergency" | "investment" | "custom";

/** طرفا التحويل: شهر، جيب، حدث من أحداث حسبة، أو خارج التطبيق */
export type EndKind = "month" | "pocket" | "event" | "external";

export type TransferStatus = "done" | "requested" | "rejected";

export type TransferReason =
  | "close" // إقفال الشهر: المتبقي للخزينة
  | "rollover" // ترحيل للشهر القادم (أو ترحيل عجز)
  | "saving" // دفعة الطوارئ أو الاستثمار
  | "withdraw" // سحب من جيب
  | "deposit" // إيداع في جيب من خارج التطبيق
  | "fund_event" // تمويل حدث من جيب
  | "event_return" // متبقي حدث يرجع لجيب
  | "move"; // نقل بين جيبين

export interface SavingRule {
  mode: "percent" | "amount";
  value: number;
}

export interface HouseholdSettings {
  emergency: SavingRule;
  investment: SavingRule;
  /** اكتمل إعداد أول مرة */
  setupDone: boolean;
  /** السنوات المقفلة: مفتاحها السنة "2026" */
  closedYears?: Record<string, YearClose>;
  /** المبلغ الافتراضي لكل سطر متكرر (مفتاحه seriesId): يُنسخ منه للشهور الجاية
   *  حتى لو تغيّر مبلغ شهر واحد بس */
  lineDefaults?: Record<string, number>;
}

/** إقفال سنة: متى ومن، وتحويلات التوزيع اللي سواها الإقفال حتى تنلغى لو انفتحت السنة */
export interface YearClose {
  at: string;
  by: string;
  transferIds: string[];
}

export interface Household {
  id: string;
  name: string;
  ownerId: string;
  currency: string;
  settings: HouseholdSettings;
  createdAt: string;
}

export interface HouseholdMember {
  id: string;
  householdId: string;
  profileId: string | null;
  displayName: string;
  phoneNormalized: string | null;
  role: MemberRole;
  createdAt: string;
}

export interface MoneyMonth {
  householdId: string;
  /** YYYY-MM */
  key: string;
  status: "open" | "closed";
  closedAt: string | null;
  closedBy: string | null;
  reopenedAt: string | null;
  reopenedBy: string | null;
}

export interface MoneyLine {
  id: string;
  householdId: string;
  monthKey: string;
  kind: LineKind;
  title: string;
  /** المتوقع (الدخل) أو المخطط/السقف (المصاريف) */
  planned: number;
  /** ما وصل فعلاً أو ما صُرف. null = لم يصل/لم يُدفع بعد */
  actual: number | null;
  /** صاحب السطر: من أضاف الدخل أو دفع المصروف */
  ownerId: string;
  /** سطر خاص: يظهر مبلغه للبقية داخل المجموع بدون تفاصيل */
  isPrivate: boolean;
  /** يتكرر كل شهر تلقائياً */
  recurring: boolean;
  /** يربط نسخ السطر المتكرر عبر الشهور (لتعديل «من هذا الشهر وما بعده») */
  seriesId: string | null;
  /** يوم الاستلام أو الاستحقاق في الشهر (1-31) */
  day: number | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Pocket {
  id: string;
  householdId: string;
  kind: PocketKind;
  name: string;
  /** الهدف (اختياري)، مثل راتب 3 أشهر للطوارئ */
  goal: number | null;
  /** جيب شخصي لا يراه غير صاحبه. null = مشترك للعائلة */
  ownerId: string | null;
  createdAt: string;
}

export interface MoneyTransfer {
  id: string;
  householdId: string;
  fromKind: EndKind;
  fromRef: string | null;
  toKind: EndKind;
  toRef: string | null;
  /** ما اقترحه التطبيق (null = لا اقتراح) */
  suggested: number | null;
  /** ما اختاره المستخدم */
  amount: number;
  status: TransferStatus;
  reason: TransferReason;
  note: string | null;
  /** الشهر الذي يخصه التحويل (للعرض) */
  monthKey: string | null;
  createdBy: string;
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  /** تحويل يمس جيباً شخصياً: لا يراه غير صاحبه */
  privateTo: string | null;
}

/** سجل التغييرات: يكتبه الخادم، والأسطر الخاصة تظهر فيه بلا تفاصيل */
export interface ActivityEntry {
  id: string;
  householdId: string;
  actorId: string | null;
  actorName: string;
  /** line | close | reopen | transfer | member */
  action: string;
  summary: string;
  monthKey: string | null;
  at: string;
}

/** مجموع الأسطر الخاصة لغيرك: يدخل في المجموع بدون اسم أو تفاصيل */
export interface HiddenSum {
  monthKey: string;
  kind: LineKind;
  planned: number;
  actual: number;
}

export interface PlanBundle {
  household: Household;
  members: HouseholdMember[];
  months: MoneyMonth[];
  lines: MoneyLine[];
  pockets: Pocket[];
  transfers: MoneyTransfer[];
  hidden: HiddenSum[];
  activity: ActivityEntry[];
}

export const ROLE_LABELS: Record<MemberRole, string> = {
  manager: "مدير الميزانية",
  member: "عضو",
  viewer: "مشاهد",
};

export const ROLE_HINTS: Record<MemberRole, string> = {
  manager: "كل شيء: الدخل والبنود، إقفال الشهر، السحب من الخزينة، ودعوة الأفراد",
  member: "يضيف دخله ومصاريفه ويسجّل ما دفعه، ويرى المجموع والمتبقي",
  viewer: "يرى الخطة فقط",
};

export const LINE_KIND_LABELS: Record<LineKind, string> = {
  income: "الدخل",
  fixed: "مصاريف ثابتة",
  variable: "مصاريف متغيرة",
};

export const POCKET_KIND_LABELS: Record<PocketKind, string> = {
  treasury: "الخزينة",
  emergency: "الطوارئ",
  investment: "الاستثمار",
  custom: "فائض",
};

export const DEFAULT_SETTINGS: HouseholdSettings = {
  emergency: { mode: "percent", value: 10 },
  investment: { mode: "percent", value: 5 },
  setupDone: false,
};

/** حركة واحدة على سطر مصروف متغير (مبلغ وتاريخ وملاحظة) */
export interface MoneyLineEntry {
  id: string;
  householdId: string;
  lineId: string;
  amount: number;
  /** YYYY-MM-DD */
  spentOn: string;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
}
