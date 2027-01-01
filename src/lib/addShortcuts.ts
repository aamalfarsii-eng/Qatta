// اختصارات زر +: المستخدم يختار أربعة من حسابي، ونطاق «إضافة مصروف» (كل الوجهات أو الصفحة الحالية)
export const SHORTCUT_KEYS = ["spend", "bill", "event", "project", "house", "bills", "split", "scan"] as const;
export type ShortcutKey = (typeof SHORTCUT_KEYS)[number];
export const DEFAULT_SHORTCUTS: ShortcutKey[] = ["spend", "bill", "event", "project"];
export type AddScope = "all" | "page";

const FAN = "hisba-fan";
const SCOPE = "hisba-add-scope";
export const SHORTCUTS_EVENT = "hisba-shortcuts";

/** أربعة مختلفة من القائمة المعروفة، وأي نقص يكمل من الافتراضي */
export function cleanShortcuts(raw: unknown): ShortcutKey[] {
  const out: ShortcutKey[] = [];
  for (const k of Array.isArray(raw) ? raw : []) if ((SHORTCUT_KEYS as readonly string[]).includes(k) && !out.includes(k)) out.push(k);
  for (const k of DEFAULT_SHORTCUTS) if (out.length < 4 && !out.includes(k)) out.push(k);
  return out.slice(0, 4);
}

export function loadShortcuts(): ShortcutKey[] {
  try { return cleanShortcuts(JSON.parse(window.localStorage.getItem(FAN) || "[]")); } catch { return [...DEFAULT_SHORTCUTS]; }
}
export function saveShortcuts(list: ShortcutKey[]) {
  try { window.localStorage.setItem(FAN, JSON.stringify(cleanShortcuts(list))); } catch { /* */ }
  window.dispatchEvent(new Event(SHORTCUTS_EVENT));
}
export function loadAddScope(): AddScope {
  try { return window.localStorage.getItem(SCOPE) === "page" ? "page" : "all"; } catch { return "all"; }
}
export function saveAddScope(s: AddScope) {
  try { window.localStorage.setItem(SCOPE, s); } catch { /* */ }
  window.dispatchEvent(new Event(SHORTCUTS_EVENT));
}

/** وجهات الإضافة: عناصر الصفحة الحالية أولًا ثم الباقي، الأحدث تعديلًا أولًا داخل كل مجموعة */
export function orderDestinations<T extends { id: string; updatedAt: string }>(all: T[], page: T[] | null): T[] {
  const here = new Set((page ?? []).map((e) => e.id));
  const newest = (a: T, b: T) => b.updatedAt.localeCompare(a.updatedAt);
  return [...all.filter((e) => here.has(e.id)).sort(newest), ...all.filter((e) => !here.has(e.id)).sort(newest)];
}
