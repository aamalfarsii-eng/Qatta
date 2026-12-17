import { isCloudEnabled } from "./supabase";

/**
 * التقسيم المخصص وعدة دافعين وتأكيد التحويل تحتاج أعمدة ترحيل
 * 202612170002_split_rules_and_settlement_confirm في Supabase.
 * في الوضع المحلي تعمل دائماً، وفي السحابة بعد تطبيق الترحيل وضبط NEXT_PUBLIC_QATTA_SPLITS_V2=1.
 */
export function splitsV2Enabled(): boolean {
  return !isCloudEnabled() || process.env.NEXT_PUBLIC_QATTA_SPLITS_V2 === "1";
}
