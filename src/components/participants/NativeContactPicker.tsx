"use client";

// قائمة جهات الجوال داخل تطبيق حسبة على أندرويد: بحث، وتحديد أكثر من اسم، ثم «أضف»
import { useCallback, useEffect, useMemo, useState } from "react";
import { NATIVE_PICK_EVENT, type NativePickRequest, type PhoneBookEntry } from "@/lib/contacts";
import { Button, Sheet, TextInput, cx } from "../ui";
import { Icon } from "../Icon";

const SHOWN = 300;

export function NativeContactPicker() {
  const [req, setReq] = useState<NativePickRequest | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());

  useEffect(() => {
    const onPick = (e: Event) => {
      const detail = (e as CustomEvent<NativePickRequest>).detail;
      if (!detail) return;
      setQ("");
      setSel(new Set());
      setReq(detail);
    };
    window.addEventListener(NATIVE_PICK_EVENT, onPick);
    return () => window.removeEventListener(NATIVE_PICK_EVENT, onPick);
  }, []);

  const finish = useCallback(
    (chosen: PhoneBookEntry[]) => {
      req?.done(chosen);
      setReq(null);
    },
    [req],
  );
  const close = useCallback(() => finish([]), [finish]);

  const list = useMemo(() => {
    if (!req) return [];
    const term = q.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    if (!term) return req.book;
    return req.book.filter((c) => c.name.toLowerCase().includes(term) || (digits.length >= 3 && c.tels.some((t) => t.replace(/\D/g, "").includes(digits))));
  }, [req, q]);

  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const add = () => finish((req?.book ?? []).filter((c) => sel.has(c.id)));

  return (
    <Sheet open={!!req} onClose={close} title="اختر من جهاتك">
      <div className="sticky top-0 z-10 -mx-1 bg-surface/95 px-1 pb-2">
        <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الرقم" inputMode="search" aria-label="بحث في الجهات" />
      </div>
      <ul className="divide-y divide-sand-100">
        {list.slice(0, SHOWN).map((c) => {
          const on = sel.has(c.id);
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => toggle(c.id)}
                aria-pressed={on}
                className="press flex w-full items-center gap-3 py-2.5 text-start"
              >
                <span
                  className={cx(
                    "grid h-6 w-6 shrink-0 place-items-center rounded-full border transition-colors",
                    on ? "border-teal-700 bg-teal-700 text-white" : "border-ink-300 text-transparent",
                  )}
                >
                  <Icon name="check" size={13} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span dir="ltr" className="block truncate text-end text-xs text-ink-500 tabular-nums">{c.tels[0]}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {list.length === 0 && <p className="py-6 text-center text-sm text-ink-500">ما فيه اسم يطابق بحثك</p>}
      {list.length > SHOWN && <p className="py-3 text-center text-xs text-ink-500">اكتب جزء من الاسم عشان تشوف الباقي</p>}
      <div className="sticky bottom-0 -mx-1 flex gap-2 bg-surface/95 px-1 pt-3">
        <Button className="flex-1" onClick={add} disabled={sel.size === 0}>
          {sel.size ? `أضف ${sel.size}` : "اختر الأسماء"}
        </Button>
        <Button variant="ghost" onClick={close}>إلغاء</Button>
      </div>
    </Sheet>
  );
}
