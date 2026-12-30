// تذكير كل من عليه مبلغ في القطة: القائمة ونصوص الرسائل. لا يُرسل شيء من هنا.
import type { EventBundle, Transfer } from "../types/budget.ts";
import { computeTransfers, invalidSettlementItems, isQattaItem } from "./accounting.ts";
import { formatMoney } from "./format.ts";
import { t as tr } from "./i18n.ts";
import { settlementItems } from "./income.ts";
import { isMonthly, latestMonthKey, monthsOf, monthView } from "./monthly.ts";
import { getSupabase } from "./supabase.ts";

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

// التنبيه الأسبوعي لصاحب الحدث (202612310002_weekly_reminder) ---------------
/** نص تنبيه الموعد. null: لا يوجد ما يُقال. stop: الكل دفع فيتوقف الموعد */
export function reminderNotice(full: EventBundle, meId: string | null): { title: string; body: string; stop: boolean } | null {
  const monthly = isMonthly(full);
  const key = monthly ? latestMonthKey(full) : null;
  if (key && monthsOf(full).find((m) => m.key === key)?.status === "closed") return null;
  const bundle = key ? monthView(full, key) : full;
  const name = `«${full.event.name.slice(0, 60)}»`;
  // بند ناقص يوقف الحساب كله، فلا نقول «الكل دفع»
  if (invalidSettlementItems(bundle).length) return { title: `${name}: الحساب واقف`, body: "فيه بنود تقسيمها ناقص. راجعها عشان نعرف مين باقي عليه.", stop: false };
  if (!computeTransfers(bundle).length) {
    // الشهرية مستمرة كل شهر، والحدث الذي لم تُسجل مدفوعاته بعد لم يخلص
    if (monthly || !settlementItems(bundle).some(isQattaItem)) return null;
    return { title: `${name}: الكل دفع`, body: "تصفّت القطة، ووقفنا التنبيه الأسبوعي.", stop: true };
  }
  const list = debtors(bundle, meId);
  if (!list.length) return null;
  const n = list.length;
  return {
    title: `${name}: ${n === 1 ? "باقي واحد ما دفع" : n === 2 ? "باقي اثنين ما دفعوا" : `باقي ${n} ما دفعوا`}`,
    body: `المجموع ${formatMoney(list.reduce((s, d) => s + d.total, 0), full.event.baseCurrency)}. اضغط وتطلع لك رسائلهم جاهزة.`,
    stop: false,
  };
}

export interface Weekly { weekday: number; hour: number }
/** undefined: غير متاح (لم يُشغّل ملف القاعدة أو انقطع الاتصال)، وnull: غير مفعّل */
export async function weeklyReminder(eventId: string, act: "get" | "set" | "off", w?: Weekly): Promise<Weekly | null | undefined> {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Riyadh";
  const { data, error } = (await getSupabase()?.rpc("event_reminder", { target: eventId, act, ...(w ? { wd: w.weekday, h: w.hour, zone } : {}) })) ?? { data: null, error: true };
  return error ? undefined : (data as Weekly | null);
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
