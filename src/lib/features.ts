import { isCloudEnabled } from "./supabase";

/**
 * التقسيم المخصص وعدة دافعين وتأكيد التحويل تحتاج أعمدة ترحيل
 * 202612170002_split_rules_and_settlement_confirm في Supabase.
 * الترحيل مطبّق على الإنتاج (تحقق 17 ديسمبر من وجود الأعمدة الستة)، فالميزة مفعّلة افتراضيًا.
 * لإيقافها في السحابة عند أي طارئ: NEXT_PUBLIC_QATTA_SPLITS_V2=0.
 */
export function splitsV2Enabled(): boolean {
  return !isCloudEnabled() || process.env.NEXT_PUBLIC_QATTA_SPLITS_V2 !== "0";
}
