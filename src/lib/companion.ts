// «رفيق حِسبة»: حالة الشخصية تُستنتج من بيانات التطبيق الحقيقية فقط، فلا تخترع تنبيهًا.
// دوال صافية تُختبر وحدها. الحفظ في المتصفح فقط، ولا يُرسل شيء لأي جهة.

import type { EventSummary } from "../types/budget.ts";
import type { PulseItem } from "./pulse.ts";

export type CompanionMood = "hello" | "calm" | "think" | "success" | "attention" | "nudge";

/** الحالة الآن: التحميل تفكير، والاحتفال أولًا إذا صار شي يستاهل، ثم التنبيه اللطيف للتأخر والتجاوز، ثم الانتباه */
export function companionMood(o: { loading: boolean; greeting: boolean; celebrate: boolean; items: Pick<PulseItem, "tone">[] }): CompanionMood {
  if (o.loading) return "think";
  if (o.celebrate) return "success";
  if (o.items.some((i) => i.tone === "danger")) return "nudge";
  if (o.items.some((i) => i.tone === "attention")) return "attention";
  if (o.greeting) return "hello";
  return "calm";
}

/** تحويلات كل حدث آخر مرة شفناه، حتى نعرف متى تسوّى */
export type MovesMemory = Record<string, number>;

export function movesOf(events: EventSummary[]): MovesMemory {
  const out: MovesMemory = {};
  for (const e of events) if (!e.archivedAt && e.type !== "project" && e.type !== "monthly" && e.participantCount > 1) out[e.id] = e.moves ?? 0;
  return out;
}

/** أحداث كان عليها تحويلات وصارت صافية من آخر مرة. أول مرة (بلا ذاكرة) ما نحتفل بشي */
export function newlySettled(before: MovesMemory | null, events: EventSummary[]): EventSummary[] {
  if (!before) return [];
  return events.filter((e) => (before[e.id] ?? 0) > 0 && !e.archivedAt && (e.moves ?? 0) === 0 && !e.unsettled);
}

export interface CompanionPrefs { hidden: boolean; still: boolean }
const PREFS_KEY = "hisba-companion";
const MOVES_KEY = "hisba-companion-moves";
type Store = Pick<Storage, "getItem" | "setItem">;
const local = (): Store | null => (typeof window === "undefined" ? null : window.localStorage);

export function readCompanionPrefs(store: Store | null = local()): CompanionPrefs {
  try {
    const v = JSON.parse(store?.getItem(PREFS_KEY) ?? "{}");
    return { hidden: v?.hidden === true, still: v?.still === true };
  } catch {
    return { hidden: false, still: false };
  }
}
export function writeCompanionPrefs(p: CompanionPrefs, store: Store | null = local()): void {
  try {
    store?.setItem(PREFS_KEY, JSON.stringify(p));
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") window.dispatchEvent(new Event(PREFS_KEY));
  } catch {
    /* التخزين ممنوع */
  }
}
export const COMPANION_PREFS_EVENT = PREFS_KEY;

export function readMoves(owner: string, store: Store | null = local()): MovesMemory | null {
  try {
    const v = JSON.parse(store?.getItem(`${MOVES_KEY}:${owner}`) ?? "null");
    return v && typeof v === "object" ? (v as MovesMemory) : null;
  } catch {
    return null;
  }
}
export function writeMoves(owner: string, m: MovesMemory, store: Store | null = local()): void {
  try {
    store?.setItem(`${MOVES_KEY}:${owner}`, JSON.stringify(m));
  } catch {
    /* التخزين ممنوع */
  }
}

// ردة فعل الرفيق في لحظات محددة فقط (حفظ، مسح فاتورة، تجاوز، وفر)، مو حركة مستمرة
export const BUDDY_EVENT = "hisba-buddy";
export type BuddyKind = "saved" | "scan" | "over" | "savings";
export function buddyReact(kind: BuddyKind, text: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(BUDDY_EVENT, { detail: { kind, text } }));
}
