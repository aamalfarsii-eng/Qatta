// إعدادات التنبيهات داخل التطبيق: لكل نوع تشغيل أو إيقاف، محفوظة على الجهاز.

export type AlertKind = "overdue" | "due" | "over" | "warranty";
export const ALERT_KINDS: { id: AlertKind; label: string; hint: string }[] = [
  { id: "overdue", label: "الدفعات المتأخرة", hint: "دفعة مضى موعدها ولم تُسجّل مدفوعة" },
  { id: "due", label: "الدفعات القريبة", hint: "دفعة موعدها خلال 7 أيام" },
  { id: "over", label: "تجاوز الميزانية", hint: "المصروف الفعلي أعلى من المخطط" },
  { id: "warranty", label: "انتهاء الضمان", hint: "ضمان منتج في فواتيري ينتهي خلال 30 يومًا" },
];
export const ALERT_PREFS_KEY = "qatta:alert-prefs";
export type AlertPrefs = Record<AlertKind, boolean>;
const ALL_ON: AlertPrefs = { overdue: true, due: true, over: true, warranty: true };

export function parseAlertPrefs(raw: string | null): AlertPrefs {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<AlertPrefs>) : {};
    const out = { ...ALL_ON };
    for (const k of Object.keys(ALL_ON) as AlertKind[]) if (typeof v[k] === "boolean") out[k] = v[k] as boolean;
    return out;
  } catch {
    return { ...ALL_ON };
  }
}

export function readAlertPrefs(): AlertPrefs {
  if (typeof window === "undefined") return { ...ALL_ON };
  try {
    return parseAlertPrefs(window.localStorage.getItem(ALERT_PREFS_KEY));
  } catch {
    return { ...ALL_ON };
  }
}

export function writeAlertPrefs(p: AlertPrefs): void {
  try {
    window.localStorage.setItem(ALERT_PREFS_KEY, JSON.stringify(p));
    window.dispatchEvent(new Event("qatta-alert-prefs"));
  } catch {
    /* وضع التصفح الخاص */
  }
}
