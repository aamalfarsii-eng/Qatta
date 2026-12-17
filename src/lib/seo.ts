// الفهرسة في محركات البحث مطفأة افتراضيًا (التطبيق كان خاصًا).
// يفعّلها المالك عند الإطلاق بإضافة SITE_INDEXABLE=1 في Vercel.
// صفحات المشاركة والقفل والـAPI تبقى مخفية دائمًا.

export const PUBLIC_PAGES = ["/", "/privacy", "/terms"] as const;

export function siteIndexable(env: Record<string, string | undefined> = process.env): boolean {
  if (env.APP_ACCESS_CODE?.trim()) return false;
  return env.SITE_INDEXABLE === "1";
}

/** هل تُفهرس هذه الصفحة؟ */
export function pathIndexable(pathname: string, env: Record<string, string | undefined> = process.env): boolean {
  if (!siteIndexable(env)) return false;
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return (PUBLIC_PAGES as readonly string[]).includes(p);
}
