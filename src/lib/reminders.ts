// تذكير كل من عليه مبلغ في القطة: القائمة ونصوص الرسائل. لا يُرسل شيء من هنا.
import type { EventBundle, Transfer } from "../types/budget.ts";
import { computeTransfers } from "./accounting.ts";
import { formatMoney } from "./format.ts";
import { t as tr } from "./i18n.ts";

export interface Debtor {
  id: string;
  name: string;
  phone: string | null;
  profileId: string | null;
  owes: (Transfer & { toName: string })[];
  total: number;
}

/** سطر لكل شخص عليه مبلغ، ولو كان يحوّل لأكثر من واحد. صاحب الجهاز لا يذكّر نفسه */
export function debtors(bundle: EventBundle, meId?: string | null): Debtor[] {
  const person = (id: string) => bundle.participants.find((p) => p.id === id);
  const out = new Map<string, Debtor>();
  for (const x of computeTransfers(bundle)) {
    if (x.fromParticipantId === meId) continue;
    const p = person(x.fromParticipantId);
    if (!p) continue;
    const d = out.get(p.id) ?? { id: p.id, name: p.displayName, phone: p.phoneNormalized, profileId: p.profileId, owes: [], total: 0 };
    d.owes.push({ ...x, toName: person(x.toParticipantId)?.displayName ?? "—" });
    d.total += x.amount;
    out.set(p.id, d);
  }
  return [...out.values()];
}

interface TextOptions { title: string; currency: string; note?: string; url?: string }
const ending = (o: TextOptions) => [o.note?.trim(), o.url ? tr("التفاصيل: {url}", { url: o.url }) : ""].filter(Boolean) as string[];

/** رسالة شخص واحد باسمه ومبلغه */
export function reminderText(d: Debtor, o: TextOptions): string {
  const money = (n: number) => formatMoney(n, o.currency);
  const one = d.owes.length === 1 ? d.owes[0] : null;
  return [
    one
      ? tr("هلا {name}، تذكير بقطة «{event}». باقي عليك {amount} تحوّلها إلى {to}.", { name: d.name, event: o.title, amount: money(one.amount), to: one.toName })
      : tr("هلا {name}، تذكير بقطة «{event}». باقي عليك:", { name: d.name, event: o.title }),
    ...(one ? [] : d.owes.map((x) => tr("• {amount} إلى {to}", { amount: money(x.amount), to: x.toName }))),
    ...ending(o),
    tr("إذا حوّلت خبّرني، وشكرًا."),
  ].join("\n");
}

/** رسالة واحدة للقروب فيها كل الباقي */
export function groupReminderText(list: Debtor[], o: TextOptions): string {
  return [
    tr("تذكير بقطة «{event}». الباقي:", { event: o.title }),
    ...list.flatMap((d) => d.owes.map((x) => tr("• {name}: {amount} إلى {to}", { name: d.name, amount: formatMoney(x.amount, o.currency), to: x.toName }))),
    ...ending(o),
    tr("اللي حوّل يخبّرنا، وشكرًا."),
  ].join("\n");
}

// متى جُهّز آخر تذكير لكل شخص، على هذا الجهاز فقط. لا نعرف إن ضغط «إرسال» داخل واتساب
const key = (eventId: string) => "qatta:reminded:" + eventId;
export function remindedAt(eventId: string): Record<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key(eventId)) ?? "{}");
    return v && typeof v === "object" ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}
export function markReminded(eventId: string, ids: string[]): Record<string, string> {
  const at = new Date().toISOString();
  const next = { ...remindedAt(eventId), ...Object.fromEntries(ids.map((id) => [id, at])) };
  try { localStorage.setItem(key(eventId), JSON.stringify(next)); } catch { /* التخزين ممنوع */ }
  return next;
}
