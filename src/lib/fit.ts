import type { CSSProperties } from "react";

/** عرض المبلغ التقريبي بوحدة حجم الخط (IBM Plex: الرقم 0.6، والفاصلة نصفه) */
export function emWidth(text: string): number {
  let w = 0;
  for (const c of text) w += /[.,٬٫\s]/.test(c) ? 0.33 : 0.62;
  return Math.max(1, Math.round(w * 100) / 100);
}

/** مع صنف .fit داخل .fit-box: يصغر المبلغ الطويل ليظهر كاملًا بدل أن يُقص */
export const fit = (text: string) => ({ "--w": emWidth(text) }) as CSSProperties;
