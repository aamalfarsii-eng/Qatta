// صندوق الإرسال: تعديلات حدث لم تصل للخادم لانقطاع الاتصال تُحفظ على الجهاز وتُرسل عند عودته.
// نحفظ مع كل حدث «الأساس» (آخر نسخة متزامنة) لندمج ثلاثيًا مع نسخة الخادم بدل الكتابة فوقها.
import type { EventBundle } from "../types/budget.ts";

export const OUTBOX_KEY = "qatta:outbox";
export interface OutboxEntry { base: EventBundle | null; mine: EventBundle; at: string }
export type Outbox = Record<string, OutboxEntry>;

export function parseOutbox(raw: string | null): Outbox {
  try {
    const v = JSON.parse(raw || "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Outbox = {};
    for (const [id, e] of Object.entries(v as Record<string, OutboxEntry>)) if (e && e.mine?.event?.id === id) out[id] = e;
    return out;
  } catch { return {}; }
}

/** يضيف أو يحدّث تعديل حدث. الأساس الأول يبقى كما هو حتى يُرسل كل ما بعده */
export function enqueue(box: Outbox, mine: EventBundle, base: EventBundle | null, at = new Date().toISOString()): Outbox {
  const id = mine.event.id;
  const { carry: _c, ...clean } = mine;
  return { ...box, [id]: { base: box[id]?.base ?? base, mine: clean, at } };
}

export function dequeue(box: Outbox, id: string): Outbox {
  const { [id]: _gone, ...rest } = box;
  return rest;
}

/** فشل بسبب الشبكة (يُعاد لاحقًا) وليس رفضًا من الخادم */
export function isNetworkError(e: unknown, online = true): boolean {
  if (!online) return true;
  const msg = e instanceof Error ? e.message : String(e ?? "");
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed|timeout|ERR_INTERNET|ERR_NETWORK/i.test(msg);
}

/** Do not acknowledge edits queued in another tab while the request was in flight. */
export function acknowledgeOutbox(box: Outbox, id: string, sent: OutboxEntry | undefined): Outbox {
  if (!sent || !box[id] || JSON.stringify(box[id]) !== JSON.stringify(sent)) return box;
  return dequeue(box, id);
}

export function outboxKey(profileId: string | null): string | null {
  return profileId ? OUTBOX_KEY + ":" + profileId : null;
}
