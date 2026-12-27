"use client";
import { useCallback, useEffect, useState } from "react";
import { approvePerson, pendingPeople, type PendingPerson } from "@/lib/pendingPeople";
import { Button } from "../ui";

/** من ينتظر موافقتي في هذا الحدث أو البيت */
export function usePendingPeople(target: string, enabled: boolean, stamp: string) {
  const [list, setList] = useState<PendingPerson[]>([]);
  useEffect(() => {
    if (!enabled) return setList([]);
    let live = true;
    void pendingPeople(target).then((r) => { if (live) setList(r); }, () => {});
    return () => { live = false; };
  }, [target, enabled, stamp]);
  const drop = useCallback((rowId: string) => setList((l) => l.filter((x) => x.rowId !== rowId)), []);
  return { of: (rowId: string) => list.find((x) => x.rowId === rowId), drop };
}

export function ApprovePerson({ pending, onApproved, notify }: { pending: PendingPerson; onApproved: (p: PendingPerson) => void; notify: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="mt-2 rounded-xl bg-sand-100 p-3 text-xs leading-relaxed text-ink-700">
      <p>{`سجّل شخص بهذا الرقم باسم «${pending.name}»، ورقمه غير مؤكد برسالة. اسأله أولًا، ثم وافق ليفتح ما شاركته معه.`}</p>
      <Button size="sm" className="mt-2 min-h-11" disabled={busy} onClick={async () => {
        setBusy(true);
        try { await approvePerson(pending); onApproved(pending); notify("تمت الموافقة، ويقدر يدخل الآن"); }
        catch (e) { notify(e instanceof Error ? e.message : "تعذّرت الموافقة. حاول مرة ثانية."); }
        finally { setBusy(false); }
      }}>نعم، هو نفسه</Button>
    </div>
  );
}
