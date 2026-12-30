// رابط انضمام للقروب (202612310001_join_links): صاحب الحدث ينشئه ويوقفه، ومن يفتحه يرسل اسمه ورقمه،
// ولا يُضاف أحد قبل موافقة صاحب الحدث.
import { t } from "./i18n.ts";
import { getSupabase, siteUrl } from "./supabase.ts";

export interface Invite { url: string; expiresAt: string }
export interface JoinRequest { id: string; name: string; phone: string }
export type JoinAnswer = "ok" | "closed" | "full" | "invalid" | "error";

const RETRY = "تعذّر الاتصال. حاول مرة ثانية.";

function toInvite(d: unknown): Invite | null {
  const r = d as { token?: string; expires_at?: string } | null;
  return r?.token && r.expires_at ? { url: `${siteUrl()}/join/${r.token}`, expiresAt: r.expires_at } : null;
}

/** undefined: الميزة غير متاحة (لم تُفعّل في قاعدة البيانات أو انقطع الاتصال)، فلا نعرضها */
export async function getInvite(eventId: string): Promise<Invite | null | undefined> {
  const { data, error } = (await getSupabase()?.rpc("event_invite", { target: eventId, act: "get" })) ?? { data: null, error: true };
  return error ? undefined : toInvite(data);
}

export async function setInvite(eventId: string, act: "new" | "off"): Promise<Invite | null> {
  const { data, error } = (await getSupabase()?.rpc("event_invite", { target: eventId, act })) ?? { data: null, error: true };
  const inv = toInvite(data);
  if (error || (act === "new" && !inv)) throw new Error(RETRY);
  return inv;
}

export async function joinRequests(eventId: string): Promise<JoinRequest[]> {
  const { data, error } = (await getSupabase()?.rpc("join_requests", { target: eventId })) ?? { data: null, error: true };
  if (error || !Array.isArray(data)) return [];
  return data.map((r: { id: string; display_name: string; phone: string }) => ({ id: r.id, name: r.display_name, phone: r.phone }));
}

export async function clearJoinRequests(ids: string[]): Promise<void> {
  const { error } = (await getSupabase()?.rpc("clear_join_requests", { ids })) ?? { error: true };
  if (error) throw new Error(RETRY);
}

/** null: الرابط غير صحيح أو موقوف. يرمي خطأ عند انقطاع الاتصال */
export async function joinInfo(token: string): Promise<{ event: string; owner: string } | null> {
  const { data, error } = (await getSupabase()?.rpc("join_info", { invite: token })) ?? { data: null, error: null };
  if (error) throw new Error(RETRY);
  return (data as { event: string; owner: string } | null) ?? null;
}

export async function sendJoin(token: string, name: string, phone: string): Promise<JoinAnswer> {
  const { data, error } = (await getSupabase()?.rpc("join_by_invite", { invite: token, person_name: name, person_phone: phone })) ?? { data: null, error: true };
  return !error && (data === "ok" || data === "closed" || data === "full" || data === "invalid") ? data : "error";
}

export function groupText(eventName: string, url: string): string {
  return t("هلا، هذا رابط الانضمام إلى «{event}» في حسبة. اكتب اسمك ورقمك وأضيفك:\n{url}", { event: eventName, url });
}
