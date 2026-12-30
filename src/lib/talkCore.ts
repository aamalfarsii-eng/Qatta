// دوال التواصل الصرفة (بلا شبكة) — مختبرة في tests/talk.test.ts

import { dateLocale } from "./i18n.ts";
export interface MentionTarget { id: string; displayName: string }
// ------------------------------------------------------------
// دوال صرفة (مختبرة)
// ------------------------------------------------------------

/** المشاركون المذكورون بـ @الاسم في النص (يطابق أطول اسم أولاً، ومرة واحدة لكل مشارك) */
export function parseMentions(body: string, participants: MentionTarget[]): string[] {
  const found = new Set<string>();
  const sorted = [...participants].filter((p) => p.displayName.trim()).sort((a, b) => b.displayName.length - a.displayName.length);
  let rest = body;
  for (const p of sorted) {
    const tag = "@" + p.displayName.trim();
    if (rest.includes(tag)) {
      found.add(p.id);
      rest = rest.split(tag).join(" ");
    }
  }
  return [...found];
}

/** يقسم النص إلى أجزاء عادية وأجزاء إشارة، للعرض */
export function splitMentions(body: string, names: string[]): { text: string; mention: boolean }[] {
  const tags = names.filter((n) => n.trim()).map((n) => "@" + n.trim()).sort((a, b) => b.length - a.length);
  const out: { text: string; mention: boolean }[] = [];
  let buf = "";
  let i = 0;
  while (i < body.length) {
    const tag = body[i] === "@" ? tags.find((t) => body.startsWith(t, i)) : undefined;
    if (tag) {
      if (buf) out.push({ text: buf, mention: false });
      out.push({ text: tag, mention: true });
      buf = "";
      i += tag.length;
    } else {
      buf += body[i];
      i += 1;
    }
  }
  if (buf) out.push({ text: buf, mention: false });
  return out;
}

export const unreadCount = (list: { readAt: string | null }[]): number => list.filter((n) => !n.readAt).length;

/** آخر إعلان مثبت */
export function latestPinned<T extends { pinned: boolean; createdAt: string }>(list: T[]): T | null {
  return list.filter((m) => m.pinned).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

/** وقت نسبي قصير: الآن، قبل ٥ د، قبل ٣ س، أمس، أو التاريخ */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const mins = Math.floor((now.getTime() - d.getTime()) / 60000);
  if (mins < 1) return "الآن";
  if (mins < 60) return `قبل ${mins} د`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `قبل ${hours} س`;
  if (hours < 48) return "أمس";
  return d.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" });
}

/** إدراج رسالة جديدة أو محدّثة في القائمة بترتيب الوقت، بلا تكرار */
export function upsertMessage<T extends { id: string; createdAt: string }>(list: T[], m: T): T[] {
  const next = list.some((x) => x.id === m.id) ? list.map((x) => (x.id === m.id ? m : x)) : [...list, m];
  return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}


/** مدة الصوت بالشكل 0:07 أو 1:25 */
export function formatSeconds(total: number): string {
  const s = Math.max(0, Math.round(total || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** وين يودّي الضغط على إشعار داخل الحدث */
export interface TalkFocus {
  /** chat: المحادثة، ideas: الاقتراحات، comments: تعليقات بند، dm: محادثة خاصة، people: المشاركون، remind: رسائل من بقي عليه */
  view: "chat" | "ideas" | "comments" | "dm" | "people" | "remind";
  itemId?: string;
  /** في الخاص: الطرف الثاني */
  peerId?: string;
  /** وقت الإشعار، نستخدمه نوصل لأقرب رسالة له */
  at?: string;
}

export function notificationFocus(n: { kind: string; itemId: string | null; createdAt: string; actorId?: string | null }): TalkFocus | null {
  if (n.kind === "dm") return n.actorId ? { view: "dm", peerId: n.actorId, at: n.createdAt } : { view: "dm" };
  if (n.kind === "suggestion" || n.kind === "suggestion_status") return { view: "ideas" };
  if (n.kind === "feedback_status") return null;
  if (n.kind === "join") return { view: "people" };
  if (n.kind === "remind") return { view: "remind" };
  if (n.itemId) return { view: "comments", itemId: n.itemId, at: n.createdAt };
  return { view: "chat", at: n.createdAt };
}

/** أقرب رسالة لوقت الإشعار (خلال دقيقتين)، لأن الإشعار ينكتب لحظة الرسالة */
export function nearestMessage<T extends { id: string; createdAt: string }>(list: T[], at: string, windowMs = 120_000): T | null {
  const t = Date.parse(at);
  if (Number.isNaN(t)) return null;
  let best: T | null = null;
  let bestGap = Infinity;
  for (const m of list) {
    const gap = Math.abs(Date.parse(m.createdAt) - t);
    if (gap < bestGap) {
      best = m;
      bestGap = gap;
    }
  }
  return bestGap <= windowMs ? best : null;
}

/** هل الرسالة من هذه المحادثة؟ العامة، أو تعليقات بند، أو الخاص بيني وبين شخص */
export function inThread(
  m: { itemId: string | null; authorId: string; recipientId?: string | null },
  t: { itemId: string | null; peerId?: string | null; me: string },
): boolean {
  const rec = m.recipientId ?? null;
  if (!t.peerId) return rec === null && (m.itemId ?? null) === t.itemId;
  if (rec === null || m.itemId) return false;
  return (m.authorId === t.me && rec === t.peerId) || (m.authorId === t.peerId && rec === t.me);
}
