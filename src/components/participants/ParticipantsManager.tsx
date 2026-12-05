"use client";

import { useEffect, useState } from "react";
import type { EventBundle, Participant, Profile } from "@/types/budget";
import { computeBalances } from "@/lib/accounting";
import { createParticipant } from "@/lib/factory";
import { formatMoney } from "@/lib/format";
import { DEFAULT_COUNTRY_CODE, formatPhoneDisplay, isValidPhone, looksLikePhone, normalizePhone } from "@/lib/phone";
import type { ContactResult, StorageAdapter } from "@/lib/storage";
import { Badge, Button, Card, SectionTitle, TextInput, cx } from "../ui";

export function ParticipantsManager({
  bundle,
  profile,
  storage,
  onChange,
  notify,
}: {
  bundle: EventBundle;
  profile: Profile;
  storage: StorageAdapter;
  onChange: (b: EventBundle) => void;
  notify: (msg: string) => void;
}) {
  const { event, participants } = bundle;
  const [query, setQuery] = useState("");
  const [guestName, setGuestName] = useState("");
  const [results, setResults] = useState<ContactResult[]>([]);
  const [searching, setSearching] = useState(false);
  const balances = computeBalances(bundle);

  const isPhone = looksLikePhone(query);
  const phone = isPhone ? normalizePhone(query, DEFAULT_COUNTRY_CODE) : null;
  const phoneValid = isValidPhone(phone);
  const alreadyIn = (ph: string | null) => !!ph && participants.some((p) => p.phoneNormalized === ph);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const r = await storage.searchContacts(q, profile);
        if (!cancelled) setResults(r);
      } catch (e) {
        if (!cancelled) notify(e instanceof Error ? e.message : "تعذّر البحث");
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, storage, profile, notify]);

  const add = (p: Participant) => {
    onChange({ ...bundle, participants: [...participants, p] });
    setQuery("");
    setGuestName("");
    setResults([]);
    notify(`أُضيف ${p.displayName}`);
  };

  const addContact = (c: ContactResult) => {
    if (alreadyIn(c.phoneNormalized)) return notify("هذا الرقم مضاف مسبقاً");
    add(createParticipant(event.id, { displayName: c.displayName, phoneNormalized: c.phoneNormalized, profileId: c.profileId }));
  };

  const addByPhone = () => {
    if (!phone || !phoneValid) return notify("رقم الجوال غير صحيح");
    if (alreadyIn(phone)) return notify("هذا الرقم مضاف مسبقاً");
    add(createParticipant(event.id, { displayName: guestName.trim() || formatPhoneDisplay(phone), phoneNormalized: phone }));
  };

  const addByName = () => {
    const name = query.trim();
    if (!name) return;
    add(createParticipant(event.id, { displayName: name }));
  };

  const updateParticipant = (id: string, patch: Partial<Participant>) =>
    onChange({ ...bundle, participants: participants.map((p) => (p.id === id ? { ...p, ...patch } : p)) });

  const remove = (p: Participant) => {
    const bal = balances.find((b) => b.participantId === p.id);
    if (bal && (bal.paid > 0 || bundle.settlements.some((s) => s.fromParticipantId === p.id || s.toParticipantId === p.id))) {
      if (!confirm(`${p.displayName} لديه مدفوعات أو تحويلات مسجلة. حذفه سيلغي ربطها بالبنود. متابعة؟`)) return;
    }
    onChange({
      ...bundle,
      participants: participants.filter((x) => x.id !== p.id),
      items: bundle.items.map((i) => ({
        ...i,
        paidByParticipantId: i.paidByParticipantId === p.id ? null : i.paidByParticipantId,
        excludedParticipantIds: i.excludedParticipantIds.filter((x) => x !== p.id),
      })),
      settlements: bundle.settlements.filter((s) => s.fromParticipantId !== p.id && s.toParticipantId !== p.id),
    });
  };

  const totalWeight = participants.reduce((a, p) => a + p.weight, 0);

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <SectionTitle hint="ابحث برقم الجوال أو الاسم — ستظهر الرحلة تلقائياً في حسابه عند تسجيله بنفس الرقم">إضافة مشارك</SectionTitle>
        <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="05xxxxxxxx أو اسم الشخص" />
        <div className="mt-2 space-y-1.5">
          {searching && <p className="text-xs text-ink-500">جارٍ البحث…</p>}
          {results.map((r) => (
            <button
              key={(r.profileId ?? "") + (r.phoneNormalized ?? r.displayName)}
              onClick={() => addContact(r)}
              disabled={alreadyIn(r.phoneNormalized)}
              className="flex w-full items-center justify-between rounded-xl border border-sand-200 px-3 py-2 text-right hover:border-teal-600 disabled:opacity-50"
            >
              <span>
                <span className="block text-sm font-semibold">{r.displayName}</span>
                <span className="num block text-[11px] text-ink-500">{formatPhoneDisplay(r.phoneNormalized)}</span>
              </span>
              {r.profileId ? <Badge tone="teal">مسجّل</Badge> : <Badge>جهة سابقة</Badge>}
            </button>
          ))}
          {isPhone && phoneValid && !results.some((r) => r.phoneNormalized === phone) && (
            <div className="rounded-xl bg-sand-50 p-3">
              <p className="text-xs text-ink-700">
                <span className="num font-bold">{formatPhoneDisplay(phone)}</span> غير مسجّل بعد — أضفه وسيرتبط تلقائياً عند تسجيله.
              </p>
              <div className="mt-2 flex gap-2">
                <TextInput value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="اسمه (اختياري)" className="h-9" />
                <Button size="sm" className="h-9 shrink-0" onClick={addByPhone}>
                  إضافة
                </Button>
              </div>
            </div>
          )}
          {isPhone && !phoneValid && query.trim().length >= 6 && <p className="text-xs text-over-600">تحقق من الرقم (مثال: 0501234567)</p>}
          {!isPhone && query.trim().length >= 2 && (
            <Button size="sm" variant="ghost" onClick={addByName}>
              + إضافة «{query.trim()}» كضيف بالاسم فقط
            </Button>
          )}
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between border-b border-sand-100 px-4 py-3">
          <p className="font-bold">المشاركون ({participants.length})</p>
          <p className="text-xs text-ink-500">
            إجمالي الحصص <b className="num text-ink-900">{totalWeight}</b>
          </p>
        </div>
        <ul className="divide-y divide-sand-100">
          {participants.map((p) => {
            const isOwner = p.profileId === event.ownerId;
            const isMe = p.profileId === profile.id || p.phoneNormalized === profile.phoneNormalized;
            const bal = balances.find((b) => b.participantId === p.id);
            return (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-teal-50 font-bold text-teal-800">{p.displayName.slice(0, 1)}</div>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1 text-sm font-semibold">
                    {p.displayName}
                    {isMe && <Badge tone="teal">أنت</Badge>}
                    {isOwner && <Badge tone="saffron">المنظّم</Badge>}
                    {!p.profileId && p.phoneNormalized && <Badge>بانتظار التسجيل</Badge>}
                  </p>
                  <p className="num text-[11px] text-ink-500">
                    {p.phoneNormalized ? formatPhoneDisplay(p.phoneNormalized) : "ضيف بالاسم"}
                    {bal && bal.paid > 0 && ` · دفع ${formatMoney(bal.paid, event.baseCurrency)}`}
                  </p>
                </div>
                <div className="flex items-center gap-1" aria-label="الحصص">
                  <button
                    className="grid h-8 w-8 place-items-center rounded-lg bg-sand-100 font-bold disabled:opacity-40"
                    onClick={() => updateParticipant(p.id, { weight: Math.max(0, Math.round((p.weight - 0.5) * 2) / 2) })}
                    disabled={p.weight <= 0}
                    aria-label="إنقاص الحصة"
                  >
                    −
                  </button>
                  <span className={cx("num w-9 text-center text-sm font-bold", p.weight === 0 && "text-ink-500")}>{p.weight}</span>
                  <button
                    className="grid h-8 w-8 place-items-center rounded-lg bg-sand-100 font-bold"
                    onClick={() => updateParticipant(p.id, { weight: Math.round((p.weight + 0.5) * 2) / 2 })}
                    aria-label="زيادة الحصة"
                  >
                    +
                  </button>
                </div>
                {!isOwner && (
                  <button onClick={() => remove(p)} className="text-xs text-over-600 hover:underline" aria-label={`حذف ${p.displayName}`}>
                    حذف
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <p className="border-t border-sand-100 px-4 py-2 text-[11px] text-ink-500">الحصة: 1 للفرد، 2 أو 3 للعائلة. الحصة 0 تعني عدم المشاركة في التكاليف.</p>
      </Card>
    </div>
  );
}
