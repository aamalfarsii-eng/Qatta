"use client";

// في صفحة المشاركين، لصاحب الحدث وحده: رابط الانضمام، ومن طلب ينضم منه
import { useCallback, useEffect, useState } from "react";
import { clearJoinRequests, getInvite, groupText, joinRequests, setInvite, type Invite, type JoinRequest } from "@/lib/joinLink";
import type { PickedContact } from "@/lib/contacts";
import { ask } from "@/lib/dialog";
import { formatDate } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";
import { Button, Card, SectionTitle, copyText } from "../ui";

export function JoinLink({ eventId, eventName, has, onAdd, notify }: {
  eventId: string;
  eventName: string;
  /** الرقم موجود عندي من قبل */
  has: (phone: string) => boolean;
  onAdd: (people: PickedContact[]) => void;
  notify: (m: string) => void;
}) {
  const [invite, setInv] = useState<Invite | null | undefined>(undefined);
  const [list, setList] = useState<JoinRequest[]>([]);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => joinRequests(eventId).then(setList, () => {}), [eventId]);
  useEffect(() => {
    let live = true;
    getInvite(eventId).then((i) => { if (live) setInv(i); }, () => {});
    void refresh();
    const again = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = window.setInterval(again, 20_000);
    document.addEventListener("visibilitychange", again);
    return () => { live = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", again); };
  }, [eventId, refresh]);

  if (invite === undefined && !list.length) return null;

  const change = async (act: "new" | "off") => {
    if (act === "off" && !(await ask("إيقاف رابط الانضمام؟ ما يقدر أحد يرسل طلبًا منه بعدها."))) return;
    setBusy(true);
    try { setInv(await setInvite(eventId, act)); if (act === "off") notify("توقف الرابط"); }
    catch (e) { notify(e instanceof Error ? e.message : "تعذّر الاتصال. حاول مرة ثانية."); }
    finally { setBusy(false); }
  };
  const answer = async (rows: JoinRequest[], add: boolean) => {
    setBusy(true);
    try {
      if (add) onAdd(rows.filter((r) => !has(r.phone)).map((r) => ({ name: r.name, phoneNormalized: r.phone })));
      await clearJoinRequests(rows.map((r) => r.id));
      setList((l) => l.filter((x) => !rows.some((r) => r.id === x.id)));
    } catch (e) { notify(e instanceof Error ? e.message : "تعذّر الاتصال. حاول مرة ثانية."); }
    finally { setBusy(false); }
  };

  return (
    <Card className="p-4">
      <SectionTitle hint="ترسله في القروب، وكل واحد يكتب اسمه ورقمه، وأنت توافق">رابط انضمام للقروب</SectionTitle>
      {list.length > 0 && (
        <div className="mb-3 rounded-xl bg-sand-100 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold">{`طلبات الانضمام (${list.length})`}</p>
            {list.length > 1 && <Button size="sm" className="min-h-11" disabled={busy} onClick={() => void answer(list, true)}>أضف الكل</Button>}
          </div>
          <ul className="mt-1 divide-y divide-sand-200">
            {list.map((r) => (
              <li key={r.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-sm" translate="no">{r.name}</b>
                  <bdi dir="ltr" className="num block text-xs text-ink-500">{formatPhoneDisplay(r.phone)}</bdi>
                </span>
                {has(r.phone) ? <span className="text-xs text-ink-500">موجود من قبل</span>
                  : <Button size="sm" className="min-h-11" disabled={busy} aria-label={`أضف ${r.name}`} onClick={() => void answer([r], true)}>أضف</Button>}
                <Button size="sm" variant="ghost" className="min-h-11" disabled={busy} aria-label={`تجاهل ${r.name}`} onClick={() => void answer([r], false)}>تجاهل</Button>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-ink-500">أضف من تعرفه فقط. من تضيفه يشوف الحدث ومصاريفه لما يسجّل برقمه.</p>
        </div>
      )}
      {invite ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11 flex-1" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(groupText(eventName, invite.url))}`, "_blank", "noopener")}>أرسله بواتساب</Button>
            <Button variant="secondary" className="min-h-11" onClick={async () => notify((await copyText(invite.url)) ? "تم نسخ الرابط" : "تعذّر النسخ")}>نسخ</Button>
            <Button variant="ghost" className="min-h-11" disabled={busy} onClick={() => void change("off")}>إيقاف</Button>
          </div>
          <p className="mt-2 text-xs text-ink-500">{`يتوقف وحده يوم ${formatDate(invite.expiresAt.slice(0, 10))}`}</p>
        </>
      ) : (
        <Button variant="secondary" className="w-full" disabled={busy || invite === undefined} onClick={() => void change("new")}>أنشئ الرابط</Button>
      )}
    </Card>
  );
}
