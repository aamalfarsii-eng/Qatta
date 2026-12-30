"use client";
// تذكير كل من عليه مبلغ من مكان واحد: واتساب لكل شخص، أو رسالة للقروب، أو تنبيه داخل حسبة لمن له حساب.
import { useEffect, useMemo, useState } from "react";
import type { EventBundle } from "@/types/budget";
import { whatsappTo } from "@/lib/contacts";
import { ask, tell } from "@/lib/dialog";
import { formatMoney } from "@/lib/format";
import { debtors, groupReminderText, markReminded, remindedAt, reminderText, type Debtor } from "@/lib/reminders";
import { dmPeers, sendMessage, timeAgo } from "@/lib/talk";
import { whatsappLink } from "@/lib/whatsapp";
import { Icon } from "../Icon";
import { Avatar, Button, Field, Sheet, copyText } from "../ui";

export interface RemindOptions {
  /** اسم الحدث كما يظهر في الرسالة، ومعه الشهر في القطة الشهرية */
  title: string;
  /** حدث سحابي بحساب حقيقي: يفتح التنبيه داخل حسبة */
  cloud: boolean;
  /** صاحب الحدث: يظهر له التنبيه الأسبوعي */
  weekly?: boolean;
  /** جاي من التنبيه الأسبوعي: تفتح القائمة مباشرة، مرة واحدة */
  openNow?: number;
  onOpened?: () => void;
  /** رابط صفحة المشاركة، لمن يحق له مشاركته */
  url?: string;
}

export function RemindSheet({ bundle, meId, options, first, open, onClose }: {
  bundle: EventBundle;
  meId?: string | null;
  options: RemindOptions;
  /** من ضغط تذكيره من بطاقة تحويله يظهر أولًا */
  first?: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const { event } = bundle;
  const cur = event.baseCurrency;
  const list = useMemo(() => {
    const all = debtors(bundle, meId);
    return first ? [...all.filter((d) => d.id === first), ...all.filter((d) => d.id !== first)] : all;
  }, [bundle, meId, first]);
  const [note, setNote] = useState("");
  const [withLink, setWithLink] = useState(false);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [done, setDone] = useState<string[]>([]);
  const [peers, setPeers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMarks(remindedAt(event.id));
    setDone([]);
    if (!options.cloud) return;
    let off = false;
    // من له حساب في الحدث. إن تعذّر، يبقى واتساب
    dmPeers(event.id).then((p) => { if (!off) setPeers(p.map((x) => x.id)); }).catch(() => {});
    return () => { off = true; };
  }, [open, event.id, options.cloud]);

  const text = { title: options.title, currency: cur, note, url: withLink ? options.url : undefined };
  const hasAccount = (d: Debtor) => !!d.profileId && peers.includes(d.profileId);
  const mark = (ids: string[]) => { setMarks(markReminded(event.id, ids)); setDone((x) => [...new Set([...x, ...ids])]); };
  const next = list.find((d) => d.phone && !done.includes(d.id));
  const sample = next ?? list[0];

  const whatsapp = (d: Debtor) => {
    window.open(whatsappTo(d.phone!, reminderText(d, text)), "_blank", "noopener");
    mark([d.id]);
  };
  const copy = async (d: Debtor) => {
    if (!(await copyText(reminderText(d, text)))) return void tell("تعذّر النسخ");
    mark([d.id]);
    void tell("نُسخ التذكير");
  };
  const notifyInApp = async (people: Debtor[]) => {
    const names = people.map((d) => d.name).join("، ");
    if (!(await ask(`يوصل الآن تنبيه ورسالة خاصة داخل حسبة إلى: ${names}. نرسل؟`))) return;
    setBusy(true);
    const results = await Promise.allSettled(people.map((d) => sendMessage({ eventId: event.id, body: reminderText(d, text), mentions: [], recipientId: d.profileId })));
    setBusy(false);
    const sent = people.filter((_, i) => results[i].status === "fulfilled");
    const failed = people.filter((_, i) => results[i].status === "rejected");
    if (sent.length) mark(sent.map((d) => d.id));
    void tell(failed.length ? `ما وصل التنبيه إلى: ${failed.map((d) => d.name).join("، ")}. جرّب مرة ثانية أو أرسل بواتساب.` : "أُرسل التنبيه داخل حسبة");
  };
  const members = list.filter(hasAccount);

  return (
    <Sheet open={open} onClose={onClose} title="ذكّر اللي عليهم">
      {list.length === 0 ? <p className="text-sm text-ink-700">ما فيه أحد عليه مبلغ الآن.</p> : (
        <div className="space-y-4">
          {next ? (
            <Button size="lg" className="w-full min-w-0" onClick={() => whatsapp(next)}>
              <Icon name="chat" size={17} /> <span className="min-w-0 truncate">{done.length ? `التالي بواتساب: ${next.name}` : `ابدأ بواتساب: ${next.name}`}</span>
            </Button>
          ) : done.length > 0 && <p role="status" className="rounded-xl bg-save-50 px-3 py-2 text-sm font-semibold text-save-600">جهّزت تذكير كل اللي عندك أرقامهم.</p>}
          <p className="text-xs text-ink-500">يفتح واتساب والرسالة مكتوبة باسمه ومبلغه، وأنت تضغط إرسال. ارجع هنا للي بعده.</p>

          <ul className="divide-y divide-sand-100">
            {list.map((d) => (
              <li key={d.id} className="space-y-2 py-3">
                <div className="flex items-center gap-3">
                  <Avatar name={d.name} size={36} />
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-sm">{d.name}</b>
                    <span className="block text-xs text-ink-500">{marks[d.id] ? `آخر تذكير ${timeAgo(marks[d.id])}` : "ما ذكّرته من هذا الجهاز"}</span>
                  </div>
                  <span className="num shrink-0 font-bold text-teal-800">{formatMoney(d.total, cur)}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {d.phone
                    ? <Button variant="secondary" className="min-h-11 flex-1" onClick={() => whatsapp(d)} aria-label={`واتساب إلى ${d.name}`}>واتساب</Button>
                    : <Button variant="secondary" className="min-h-11 flex-1" onClick={() => void copy(d)} aria-label={`انسخ رسالة ${d.name}`}>ما له رقم، انسخ الرسالة</Button>}
                  {hasAccount(d) && <Button variant="secondary" className="min-h-11 flex-1" disabled={busy} onClick={() => void notifyInApp([d])} aria-label={`تنبيه داخل حسبة إلى ${d.name}`}><Icon name="bell" size={15} /> تنبيه في حسبة</Button>}
                </div>
              </li>
            ))}
          </ul>

          {list.length > 1 && (
            <div className="grid gap-2">
              {members.length > 1 && <Button variant="secondary" className="min-h-11" disabled={busy} onClick={() => void notifyInApp(members)}><Icon name="bell" size={16} /> {`نبّه كل اللي لهم حساب (${members.length})`}</Button>}
              <Button variant="secondary" className="min-h-11" onClick={() => { window.open(whatsappLink(groupReminderText(list, text)), "_blank", "noopener"); setMarks(markReminded(event.id, list.map((d) => d.id))); }}><Icon name="users" size={16} /> رسالة وحدة للقروب</Button>
              <p className="text-xs text-ink-500">رسالة القروب تعرض أسماء الكل ومبالغهم.</p>
            </div>
          )}

          <Field label="كلمة تضيفها على الرسالة (اختياري)">
            <input className="h-11 w-full rounded-xl border border-sand-200 bg-surface px-3" maxLength={300} value={note} placeholder="مثلاً: ياليت قبل الخميس" onChange={(e) => setNote(e.target.value)} />
          </Field>
          {options.url && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="size-5" checked={withLink} onChange={(e) => setWithLink(e.target.checked)} />
              <span>أرفق رابط تفاصيل القطة{event.sharePermission === "edit" && <span className="block text-xs text-saffron-800">الرابط يسمح لمن يفتحه بتعديل المصاريف</span>}</span>
            </label>
          )}
          <div>
            <p className="mb-1 text-xs font-semibold text-ink-500">شكل الرسالة</p>
            <p translate="no" className="whitespace-pre-line break-words rounded-xl bg-sand-50 p-3 text-sm">{reminderText(sample, text)}</p>
          </div>
        </div>
      )}
    </Sheet>
  );
}
