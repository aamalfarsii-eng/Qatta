// ودجت الشاشة الرئيسية في أندرويد: التطبيق يرسل ملخص الحدث المعروض، والودجت يعرضه بدون فتح التطبيق
import { nativePlugin } from "./native.ts";

export interface WidgetData {
  /** فاضي = ما في حدث (أو خرج المستخدم): الودجت يعرض «افتح حسبة» */
  eventId: string;
  title: string;
  label: string;
  amount: string;
  caption: string;
  /** 0-100 */
  pct: number;
  over: boolean;
  rtl: boolean;
  /** نصوص الأزرار بلغة المستخدم */
  quick: string;
  scan: string;
  empty: string;
}

interface WidgetPlugin {
  update(o: WidgetData): Promise<void>;
}

let last = "";

/** يرسل للودجت لو تغيّر شي فقط (ما في فائدة نكتب نفس البيانات كل رسم) */
export function pushWidget(d: WidgetData): boolean {
  const w = nativePlugin<WidgetPlugin>("HisbaWidget");
  if (!w) return false;
  const clean: WidgetData = { ...d, pct: Math.max(0, Math.min(100, Math.round(d.pct || 0))) };
  const key = JSON.stringify(clean);
  if (key === last) return true;
  last = key;
  w.update(clean).catch(() => {
    last = "";
  });
  return true;
}

export function clearWidget(empty: string, quick: string, scan: string, rtl: boolean): void {
  pushWidget({ eventId: "", title: "", label: "", amount: "", caption: "", pct: 0, over: false, rtl, quick, scan, empty });
}
