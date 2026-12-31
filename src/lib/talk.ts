// التواصل: المحادثة، التعليقات على البنود، الاقتراحات، «اقترح علينا»، والإشعارات.
// يعمل مع الحساب السحابي فقط، لأن الكلام يحتاج أكثر من شخص.

import { getSupabase } from "./supabase";

export interface ChatMessage {
  id: string;
  eventId: string;
  itemId: string | null;
  authorId: string;
  authorName: string;
  body: string;
  mentions: string[];
  pinned: boolean;
  createdAt: string;
  editedAt: string | null;
  /** صورة أو رسالة صوتية مرفقة (مسارها في مخزن chat-media) */
  attachment?: ChatAttachment | null;
  /** رسالة خاصة: المستلم وحده يراها مع كاتبها */
  recipientId?: string | null;
}

export type AttachmentKind = "image" | "audio";
export interface ChatAttachment {
  path: string;
  kind: AttachmentKind;
  /** مدة الصوت بالثواني، أو أبعاد الصورة */
  meta: { seconds?: number; width?: number; height?: number };
}

export type SuggestionStatus = "new" | "reviewing" | "approved" | "rejected";
export interface Suggestion {
  id: string;
  eventId: string;
  authorId: string;
  authorName: string;
  title: string;
  body: string | null;
  status: SuggestionStatus;
  reply: string | null;
  createdAt: string;
  updatedAt: string;
}

export type FeedbackStatus = "new" | "reviewing" | "done";
export interface Feedback {
  id: string;
  userId: string;
  userName: string;
  body: string;
  status: FeedbackStatus;
  adminReply: string | null;
  /** بريد صاحب الملاحظة إن كتبه: يوصله الرد عليه */
  contactEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NotificationKind = "dm" | "mention" | "announcement" | "comment" | "message" | "suggestion" | "suggestion_status" | "feedback_status" | "join" | "remind" | "points";
export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  eventId: string | null;
  itemId: string | null;
  /** من أرسل (للخاص: نفتح المحادثة معه) */
  actorId?: string | null;
  readAt: string | null;
  createdAt: string;
}

export const SUGGESTION_STATUS: Record<SuggestionStatus, string> = { new: "جديد", reviewing: "قيد الدراسة", approved: "معتمد", rejected: "مرفوض" };
export const FEEDBACK_STATUS: Record<FeedbackStatus, string> = { new: "جديد", reviewing: "قيد الدراسة", done: "نُفّذ" };

export { inThread, parseMentions, splitMentions, unreadCount, latestPinned, timeAgo, upsertMessage, formatSeconds, notificationFocus, nearestMessage, type TalkFocus } from "./talkCore";

// ------------------------------------------------------------
// السحابة
// ------------------------------------------------------------

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? null : String(v));

export const toMessage = (r: Row): ChatMessage => ({
  id: String(r.id),
  eventId: String(r.event_id),
  itemId: s(r.item_id),
  authorId: String(r.author_id),
  authorName: String(r.author_name ?? ""),
  body: String(r.body ?? ""),
  mentions: (r.mentions as string[] | null) ?? [],
  pinned: !!r.pinned,
  createdAt: String(r.created_at),
  editedAt: s(r.edited_at),
  attachment: r.attachment_path
    ? { path: String(r.attachment_path), kind: r.attachment_kind === "audio" ? "audio" : "image", meta: (r.attachment_meta as ChatAttachment["meta"]) ?? {} }
    : null,
  recipientId: s(r.recipient_id),
});
const toSuggestion = (r: Row): Suggestion => ({
  id: String(r.id),
  eventId: String(r.event_id),
  authorId: String(r.author_id),
  authorName: String(r.author_name ?? ""),
  title: String(r.title ?? ""),
  body: s(r.body),
  status: r.status as SuggestionStatus,
  reply: s(r.reply),
  createdAt: String(r.created_at),
  updatedAt: String(r.updated_at),
});
const toFeedback = (r: Row): Feedback => ({
  id: String(r.id),
  userId: String(r.user_id),
  userName: String(r.user_name ?? ""),
  body: String(r.body ?? ""),
  status: r.status as FeedbackStatus,
  adminReply: s(r.admin_reply),
  contactEmail: s(r.contact_email),
  createdAt: String(r.created_at),
  updatedAt: String(r.updated_at),
});
export const toNotification = (r: Row): AppNotification => ({
  id: String(r.id),
  kind: r.kind as NotificationKind,
  title: String(r.title ?? ""),
  body: s(r.body),
  eventId: s(r.event_id),
  itemId: s(r.item_id),
  actorId: s(r.actor_id),
  readAt: s(r.read_at),
  createdAt: String(r.created_at),
});

function db() {
  const c = getSupabase();
  if (!c) throw new Error("التواصل يحتاج تسجيل الدخول بحساب");
  return c;
}
function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export const talkAvailable = (): boolean => !!getSupabase();

// الرسائل -----------------------------------------------------
// قبل ترحيل الرسائل الخاصة (202612190002) ما فيه عمود recipient_id: المحادثة العامة تشتغل كما كانت
let privateReady: boolean | null = null;
const missingColumn = (e: { message?: string; code?: string } | null) => !!e && (e.code === "42703" || /recipient_id/.test(e.message ?? ""));

export async function listMessages(eventId: string, itemId: string | null = null, before?: Pick<ChatMessage, "id" | "createdAt">, peerId?: string | null): Promise<ChatMessage[]> {
  if (peerId && privateReady === false) throw new Error("الرسائل الخاصة تحتاج تحديث قاعدة البيانات");
  const run = async (withPrivate: boolean) => {
  let q = db().from("event_messages").select("*").eq("event_id", eventId).order("created_at", { ascending: false }).order("id",{ascending:false}).limit(300);
  if(before){
    if(!/^[0-9a-f-]{36}$/i.test(before.id)||!/^[0-9TZ+:.-]+$/.test(before.createdAt))throw Error("invalid cursor");
    q=q.or("created_at.lt."+before.createdAt+",and(created_at.eq."+before.createdAt+",id.lt."+before.id+")");
  }
  q = itemId ? q.eq("item_id", itemId) : q.is("item_id", null);
  // العامة بدون الخاص، والخاص: الرسائل بيني وبين هذا الشخص (السياسات ما ترجع إلا ما أنا طرف فيه)
  if (peerId) {
    if (!/^[0-9a-f-]{36}$/i.test(peerId)) throw Error("invalid peer");
    q = q.not("recipient_id", "is", null).or(`author_id.eq.${peerId},recipient_id.eq.${peerId}`);
  } else if (withPrivate) q = q.is("recipient_id", null);
  return await q;
  };
  let res = await run(privateReady !== false);
  if (privateReady !== false && missingColumn(res.error)) {
    privateReady = false;
    if (peerId) throw new Error("الرسائل الخاصة تحتاج تحديث قاعدة البيانات");
    res = await run(false);
  } else if (!res.error && privateReady === null) privateReady = true;
  return (check(res) as Row[]).map(toMessage).reverse();
}
export async function sendMessage(input: { eventId: string; itemId?: string | null; body: string; mentions: string[]; pinned?: boolean; attachment?: ChatAttachment | null; recipientId?: string | null }): Promise<ChatMessage> {
  const dm = input.recipientId ?? null;
  const a = dm ? null : input.attachment;
  const row = {
    event_id: input.eventId,
    item_id: input.itemId ?? null,
    body: input.body.trim(),
    mentions: input.mentions,
    pinned: !dm && !!input.pinned,
    ...(dm ? { recipient_id: dm, item_id: null, mentions: [] } : {}),
    ...(a ? { attachment_path: a.path, attachment_kind: a.kind, attachment_meta: a.meta } : {}),
  };
  return toMessage(check(await db().from("event_messages").insert(row).select().single()) as Row);
}

// المرفقات ----------------------------------------------------
const MEDIA_BUCKET = "chat-media";
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "audio/webm": "webm", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/ogg": "ogg", "audio/aac": "aac" };

/** يرفع الملف في مجلد الحدث ويرجّع المرفق الجاهز للإرسال */
export async function uploadChatMedia(eventId: string, blob: Blob, kind: AttachmentKind, meta: ChatAttachment["meta"] = {}): Promise<ChatAttachment> {
  const type = (blob.type || (kind === "audio" ? "audio/webm" : "image/jpeg")).split(";")[0];
  const path = `${eventId}/${crypto.randomUUID()}.${EXT[type] ?? "bin"}`;
  const { error } = await db().storage.from(MEDIA_BUCKET).upload(path, blob, { contentType: type, upsert: false });
  if (error) throw new Error(error.message.includes("mime") ? "نوع الملف غير مدعوم" : error.message.includes("size") ? "الملف كبير، الحد 10 ميجا" : "تعذّر رفع الملف");
  return { path, kind, meta };
}

const urlCache = new Map<string, { url: string; until: number }>();
/** رابط مؤقت للمرفق، يقرأه أعضاء الحدث فقط */
export async function mediaUrl(path: string): Promise<string> {
  const hit = urlCache.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data, error } = await db().storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600);
  if (error || !data) throw new Error("تعذّر فتح المرفق");
  urlCache.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}
export async function setPinned(id: string, pinned: boolean): Promise<void> {
  check(await db().from("event_messages").update({ pinned }).eq("id", id));
}
export async function deleteMessage(id: string, attachmentPath?: string | null): Promise<void> {
  check(await db().from("event_messages").delete().eq("id", id));
  if (attachmentPath) await db().storage.from(MEDIA_BUCKET).remove([attachmentPath]).catch(() => undefined);
}
/** من أقدر أراسل على الخاص في هذا الحدث (أصحاب الحسابات، بدوني) */
export async function dmPeers(eventId: string): Promise<{ id: string; name: string }[]> {
  const res = await db().rpc("event_dm_peers", { e: eventId });
  if (res.error && (res.error.code === "PGRST202" || res.error.code === "42883")) throw new Error("الرسائل الخاصة تحتاج تحديث قاعدة البيانات");
  const rows = check(res) as Row[] | null;
  return (rows ?? []).map((r) => ({ id: String(r.profile_id), name: String(r.display_name ?? "") }));
}
/** عدد التعليقات لكل بند في الحدث */
export async function commentCounts(eventId: string): Promise<Record<string, number>> {
  const rows = check(await db().from("event_messages").select("item_id").eq("event_id", eventId).not("item_id", "is", null)) as Row[];
  const out: Record<string, number> = {};
  for (const r of rows) out[String(r.item_id)] = (out[String(r.item_id)] ?? 0) + 1;
  return out;
}
/** متابعة فورية: رسائل جديدة أو معدّلة أو محذوفة في الحدث */
export function subscribeMessages(eventId: string, on: (change: { type: "upsert"; message: ChatMessage } | { type: "delete"; id: string }) => void): () => void {
  const c = getSupabase();
  if (!c) return () => {};
  const ch = c
    .channel(`talk-${eventId}-${Math.random().toString(36).slice(2, 8)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "event_messages", filter: `event_id=eq.${eventId}` }, (p) => {
      if (p.eventType === "DELETE") on({ type: "delete", id: String((p.old as Row).id) });
      else on({ type: "upsert", message: toMessage(p.new as Row) });
    })
    .subscribe();
  return () => {
    c.removeChannel(ch);
  };
}

// الاقتراحات ---------------------------------------------------
export async function canAnnounce(eventId: string): Promise<boolean> {
  const res = await db().rpc("can_announce", { e: eventId });
  return !res.error && res.data === true;
}
export async function listSuggestions(eventId: string): Promise<Suggestion[]> {
  return (check(await db().from("event_suggestions").select("*").eq("event_id", eventId).order("created_at", { ascending: false })) as Row[]).map(toSuggestion);
}
export async function sendSuggestion(eventId: string, title: string, body: string): Promise<Suggestion> {
  const row = { event_id: eventId, title: title.trim(), body: body.trim() || null };
  return toSuggestion(check(await db().from("event_suggestions").insert(row).select().single()) as Row);
}
export async function answerSuggestion(id: string, status: SuggestionStatus, reply: string): Promise<void> {
  check(await db().from("event_suggestions").update({ status, reply: reply.trim() || null }).eq("id", id));
}
export async function deleteSuggestion(id: string): Promise<void> {
  check(await db().from("event_suggestions").delete().eq("id", id));
}

// «اقترح علينا» -------------------------------------------------
export async function sendFeedback(body: string, email = ""): Promise<void> {
  const { data } = await db().auth.getUser();
  check(await db().from("app_feedback").insert({ body: body.trim(), user_id: data.user?.id, ...(email.trim() ? { contact_email: email.trim() } : {}) }));
}
/** هل الرد بالإيميل جاهز؟ قبل ترحيل 202612310003 لا عمود للبريد، فلا نعد المستخدم برسالة */
export async function feedbackMailReady(): Promise<boolean> {
  return !(await db().from("app_feedback").select("contact_email").limit(1)).error;
}
export type FeedbackMailState = "queued" | "sending" | "sent" | "failed";
/** للأدمن: حالة رسالة الرد لكل ملاحظة */
export async function feedbackMailStates(): Promise<Record<string, FeedbackMailState>> {
  const { data } = await db().from("app_feedback_mail").select("feedback_id, state").limit(200);
  return Object.fromEntries(((data ?? []) as Row[]).map((r) => [String(r.feedback_id), r.state as FeedbackMailState]));
}
/** ملاحظات صاحب الجلسة وحده، حتى لو كان أدمن */
export async function myFeedback(): Promise<Feedback[]> {
  const { data } = await db().auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) return [];
  return (check(await db().from("app_feedback").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(50)) as Row[]).map(toFeedback);
}
/** للأدمن: كل الملاحظات (السياسات تقرر) */
export async function listFeedback(): Promise<Feedback[]> {
  return (check(await db().from("app_feedback").select("*").order("created_at", { ascending: false }).limit(200)) as Row[]).map(toFeedback);
}
export async function answerFeedback(id: string, status: FeedbackStatus, reply: string): Promise<void> {
  check(await db().from("app_feedback").update({ status, admin_reply: reply.trim() || null }).eq("id", id));
}

// الإشعارات ----------------------------------------------------
export async function listNotifications(): Promise<AppNotification[]> {
  return (check(await db().from("notifications").select("*").order("created_at", { ascending: false }).limit(50)) as Row[]).map(toNotification);
}
export async function markAllRead(): Promise<void> {
  check(await db().from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null));
}
export async function markRead(id: string): Promise<void> {
  check(await db().from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id));
}
export function subscribeNotifications(userId: string, on: (n: AppNotification) => void): () => void {
  const c = getSupabase();
  if (!c) return () => {};
  const ch = c
    .channel(`notes-${userId}-${Math.random().toString(36).slice(2, 8)}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, (p) => on(toNotification(p.new as Row)))
    .subscribe();
  return () => {
    c.removeChannel(ch);
  };
}

