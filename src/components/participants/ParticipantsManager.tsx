"use client";
import { ask, tell } from "@/lib/dialog";

import { useEffect, useRef, useState } from "react";
import type { EventBundle, Participant, Profile } from "@/types/budget";
import { createParticipant } from "@/lib/factory";
import { formatMoney } from "@/lib/format";
import { paidBy } from "@/lib/paidBy";
import { participantLinks, participantNet, removeParticipantSafely, settleParticipantShare, spreadParticipantShare, type ShareOnRemove } from "@/lib/accounting";
import { uuid } from "@/lib/ids";
import { siteUrl } from "@/lib/supabase";
import { t as tr } from "@/lib/i18n";
import { splitsV2Enabled } from "@/lib/features";
import { moneyFromMonth, activeParticipants, formatMonth, monthView, prevMonthKey, removeFromMonth, setWeightFrom, weightIn } from "@/lib/monthly";
import { homeCountry, formatPhoneDisplay, isValidPhone, looksLikePhone, normalizePhone, toLatinDigits } from "@/lib/phone";
import type { ContactResult, StorageAdapter } from "@/lib/storage";
import { contactsSupported, type PickedContact, inviteText, isIOS, pickContacts, pickProblem, smsTo, whatsappTo } from "@/lib/contacts";
import { Avatar, Badge, Button, Card, SectionTitle, Sheet, TextInput, cx } from "../ui";
import { Icon } from "../Icon";
import { JoinLink } from "../join/JoinLink";
import { PaidBySheet } from "./PaidBySheet";
import { ApprovePerson, usePendingPeople } from "./ApprovePerson";

export function ParticipantsManager({
  bundle,
  profile,
  storage,
  onChange,
  notify,
  monthKey,
  locked = false,
  readOnly = false,
  canSetAccess = false,
}: {
  bundle: EventBundle;
  profile: Profile;
  storage: StorageAdapter;
  onChange: (b: EventBundle) => void;
  notify: (msg: string) => void;
  /** في القطة الشهرية: الشهر المعروض. الإضافة والإخراج تسري منه وما بعده فقط */
  monthKey?: string;
  /** الشهر مقفل: عرض فقط */
  locked?: boolean;
  /** صلاحيتي مشاهدة فقط */
  readOnly?: boolean;
  /** صاحب الحدث يحدد لكل مشارك: تعديل أو مشاهدة */
  canSetAccess?: boolean;
}) {
  const { event } = bundle;
  // المحذوف يختفي من القائمة، ويبقى في الحسابات بس لو له مبالغ مسجلة
  const participants = (monthKey ? activeParticipants(bundle, monthKey) : bundle.participants).filter((p) => !p.removedAt);
  const removedCount = bundle.participants.filter((p) => p.removedAt).length;
  const [query, setQuery] = useState("");
  const [guestName, setGuestName] = useState("");
  const [results, setResults] = useState<ContactResult[]>([]);
  const [searching, setSearching] = useState(false);
  const shown = monthKey ? monthView(bundle, monthKey) : bundle;
  const [paidOf, setPaidOf] = useState<string | null>(null);
  const paidPerson = paidOf ? shown.participants.find((p) => p.id === paidOf) : undefined;

  const waiting = usePendingPeople(event.id, storage.mode === "cloud" && event.ownerId === profile.id && !readOnly,
    bundle.participants.filter((p) => !p.profileId && p.phoneNormalized && !p.removedAt).map((p) => p.id).join());
  const [canPick, setCanPick] = useState(false);
  useEffect(() => setCanPick(contactsSupported()), []);
  const member=(p:Participant):Participant=>event.type==="project"?{...p,projectRole:"viewer",weight:0}:p;
  // شاشة الجهات تبقى مفتوحة وقتًا، وقد يصل تعديل من غيري في الأثناء: نضيف على آخر نسخة
  const latest = useRef(bundle);
  latest.current = bundle;
  const fromContacts = async () => {
    const res = await pickContacts();
    const picked = res.contacts;
    if (!picked.length) {
      const msg = pickProblem(res);
      if (msg) notify(msg);
      return;
    }
    addPeople(picked);
  };
  const addPeople = (picked: PickedContact[]) => {
    if (!picked.length) return;
    const fresh: Participant[] = [];
    let skipped = 0;
    for (const c of picked) {
      if (c.phoneNormalized && (alreadyIn(c.phoneNormalized) || fresh.some((f) => f.phoneNormalized === c.phoneNormalized))) {
        skipped++;
        continue;
      }
      fresh.push(
        createParticipant(event.id, {
          displayName: c.name || formatPhoneDisplay(c.phoneNormalized),
          phoneNormalized: c.phoneNormalized,
          activeFrom: monthKey,
        }),
      );
    }
    if (fresh.length) onChange({ ...latest.current, participants: [...latest.current.participants, ...fresh.map(member)] });
    notify(fresh.length ? `أُضيف ${fresh.length}${skipped ? `، و${skipped} موجودين من قبل` : ""}` : "كلهم مضافين من قبل");
  };
  const invite = (p: Participant, via: "wa" | "sms") => {
    if (!p.phoneNormalized) return;
    const text = inviteText({ name: p.displayName, eventName: event.name, url: siteUrl() });
    window.open(via === "wa" ? whatsappTo(p.phoneNormalized, text) : smsTo(p.phoneNormalized, text, isIOS()), "_blank", "noopener");
  };

  const isPhone = looksLikePhone(query);
  const phone = isPhone ? normalizePhone(query, homeCountry()) : null;
  const phoneValid = isValidPhone(phone);
  // في القطة الشهرية: من خرج في شهر سابق لا يُعد موجوداً، ومن سيبدأ لاحقاً يُعد موجوداً
  const alreadyIn = (ph: string | null) =>
    !!ph && bundle.participants.some((p) => p.phoneNormalized === ph && (!monthKey || !p.activeTo || p.activeTo >= monthKey));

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
    onChange({ ...bundle, participants: [...bundle.participants, member(p)] });
    setQuery("");
    setGuestName("");
    setResults([]);
    notify(`أُضيف ${p.displayName}`);
  };

  /**
   * شخص خرج من القطة الشهرية ويعود: إن خرج في الشهر السابق مباشرة يُكمل بنفس سجله.
   * إن كانت بينهما شهور غاب فيها لا نعيده (حتى لا يُحسب عليه ما فاته)، ويُضاف بالاسم.
   */
  const rejoin = (ph: string | null): boolean => {
    if (!monthKey || !ph) return false;
    const old = bundle.participants.find((p) => p.phoneNormalized === ph && p.activeTo && p.activeTo < monthKey);
    if (!old) return false;
    if (old.activeTo !== prevMonthKey(monthKey)) {
      notify(`${old.displayName} كان في المصروف المشترك حتى ${formatMonth(old.activeTo!)}. أضفه بالاسم فقط ليبدأ من هذا الشهر`);
      return true;
    }
    onChange({ ...bundle, participants: bundle.participants.map((p) => (p.id === old.id ? { ...p, activeTo: null } : p)) });
    setQuery("");
    setGuestName("");
    setResults([]);
    notify(`عاد ${old.displayName} إلى المصروف المشترك من ${formatMonth(monthKey)}`);
    return true;
  };

  const addContact = (c: ContactResult) => {
    if (alreadyIn(c.phoneNormalized)) return notify("هذا الرقم مضاف مسبقاً");
    if (rejoin(c.phoneNormalized)) return;
    add(createParticipant(event.id, { displayName: c.displayName, phoneNormalized: c.phoneNormalized, profileId: c.linkable === false ? null : c.profileId, activeFrom: monthKey }));
  };

  const addByPhone = () => {
    if (!phone || !phoneValid) return notify("رقم الجوال غير صحيح");
    if (alreadyIn(phone)) return notify("هذا الرقم مضاف مسبقاً");
    if (rejoin(phone)) return;
    add(createParticipant(event.id, { displayName: guestName.trim() || formatPhoneDisplay(phone), phoneNormalized: phone, activeFrom: monthKey }));
  };

  const addByName = () => {
    const name = query.trim();
    if (!name) return;
    add(createParticipant(event.id, { displayName: name, activeFrom: monthKey }));
  };

  const updateParticipant = (id: string, patch: Partial<Participant>) =>
    onChange({ ...bundle, participants: bundle.participants.map((p) => (p.id === id ? { ...p, ...patch } : p)) });

  // في القطة الشهرية تتغير الحصة من الشهر المفتوح وما بعده، والشهور السابقة تبقى بحصتها
  const changeWeight = async (p: Participant, weight: number) => {
    if(event.type==="project"){
      if(weight===0&&!bundle.participants.some(x=>x.id!==p.id&&x.weight>0))return notify("يلزم شريك مالي واحد على الأقل");
      if(weight!==p.weight&&bundle.items.length&&!(await ask("تغيير الحصة يعيد حساب توزيع مصاريف المشروع السابقة والتسويات. متابعة؟")))return;
    }
    if (!monthKey) return updateParticipant(p.id, { weight });
    onChange(setWeightFrom(bundle, p.id, monthKey, weight));
    notify(`حصة ${p.displayName} صارت ${weight} من ${formatMonth(monthKey)} وما بعده`);
  };
  const changedHere = (p: Participant) => {
    if (!monthKey) return false;
    const full = bundle.participants.find((x) => x.id === p.id);
    return !!full?.weightHistory?.some((s) => s.from === monthKey) && weightIn(full, prevMonthKey(monthKey)) !== p.weight;
  };

  const remove = async (p: Participant) => {
    if (monthKey) {
      if (moneyFromMonth(bundle, p.id, monthKey)) {
        await tell(`${p.displayName} له مدفوعات أو تحويلات في ${formatMonth(monthKey)}. إخراجه الآن يلغيها ويغيّر أرصدة الباقين. غيّر الدافع أو احذف التحويل أولاً، أو أخرجه من الشهر التالي.`);
        return;
      }
      if (!(await ask(`إخراج ${p.displayName} من ${formatMonth(monthKey)} وما بعده؟ حسابات الشهور السابقة تبقى كما هي.`))) return;
      onChange(removeFromMonth(bundle, p.id, monthKey));
      notify(`خرج ${p.displayName} من المصروف المشترك`);
      return;
    }
    // المرتبط بمبالغ لا يُحذف حتى لا تتغير أرصدة الآخرين: يبقى بحصة صفر وتُجمّد أنصبته السابقة
    const links = participantLinks(bundle, p.id);
    if (links.linked && !splitsV2Enabled()) {
      await tell(`${p.displayName} مرتبط بمبالغ أو تحويلات، وحذفه يغيّر أرصدة الآخرين. استبعده من البنود الجديدة أو سوِّ حساباته أولاً.`);
      return;
    }
    if (links.linked) {
      // لا يُحذف قبل ما يختار مصير حصته
      setShareChoice(null);
      setRemoving(p);
      return;
    }
    if (!(await ask(`حذف ${p.displayName}؟ حصته في البنود المخططة تتوزع على الباقين.`))) return;
    const result = removeParticipantSafely(bundle, p.id);
    onChange(result.bundle);
    notify(`حُذف ${p.displayName}`);
  };

  const [removing, setRemoving] = useState<Participant | null>(null);
  const [shareChoice, setShareChoice] = useState<ShareOnRemove | null>(null);
  const removingNet = removing ? participantNet(bundle, removing.id) : 0;
  const fmtBase = (n: number) => formatMoney(n, bundle.event.baseCurrency);
  const settlePreview = removing ? settleParticipantShare(bundle, removing.id, uuid) : null;
  const confirmRemove = () => {
    if (!removing || !shareChoice) return;
    const name = removing.displayName;
    if (shareChoice === "spread") {
      const r = spreadParticipantShare(bundle, removing.id);
      onChange(r.bundle);
      notify(r.mode === "deleted" ? `حُذف ${name} وتوزعت حصته على الباقين` : `حُذف ${name} وتوزعت حصته على الباقين. دفع مبالغ قبل، فيبقى في التسوية لين ياخذها`);
    } else if (shareChoice === "paid") {
      const r = settleParticipantShare(bundle, removing.id, uuid);
      if (!r) return;
      onChange(r.bundle);
      notify(`حُذف ${name} وسُجّلت حصته مدفوعة (${fmtBase(r.amount)})`);
    } else {
      const r = removeParticipantSafely(bundle, removing.id);
      onChange(r.bundle);
      notify(r.mode === "deleted" ? `حُذف ${name}` : `حُذف ${name} وبقيت حصته معلّقة في التسوية`);
    }
    setRemoving(null);
    setShareChoice(null);
  };
  const shareOptions: { id: ShareOnRemove; title: string; hint: string; disabled?: boolean }[] = removing ? [
    { id: "spread", title: "توزيع حصته على الباقين", hint: "يطلع من تقسيم البنود، ونصيبه يتوزع على الباقين بنفس نسبهم" },
    { id: "paid", title: "تسجيلها كمدفوعة", hint: settlePreview ? `نسجّل تحويل منه بـ ${fmtBase(settlePreview.amount)} يصفّي رصيده` : removingNet > 0 ? "ما عليه شي، رصيده له" : "التسوية غير جاهزة. راجع البنود في القطة أولًا", disabled: !settlePreview },
    { id: "pending", title: "إبقاؤها معلّقة", hint: "يختفي من القائمة، ورصيده يبقى زي ما هو في القطة" },
  ] : [];

  const totalWeight = participants.reduce((a, p) => a + p.weight, 0);

  return (
    <div className="space-y-4">
      <Sheet open={!!removing} onClose={() => { setRemoving(null); setShareChoice(null); }} title={removing ? `حذف ${removing.displayName}` : ""}>
        {removing && (
          <div className="space-y-3">
            <p className="text-sm text-ink-700">
              {Math.abs(removingNet) < 0.005 ? tr("{name} مرتبط ببنود في القطة. وش نسوي بحصته؟", { name: removing.displayName }) : removingNet < 0 ? tr("على {name} {v} في القطة. وش نسوي بحصته؟", { name: removing.displayName, v: fmtBase(-removingNet) }) : tr("لـ {name} {v} في القطة. وش نسوي بحصته؟", { name: removing.displayName, v: fmtBase(removingNet) })}
            </p>
            <div role="radiogroup" aria-label="حصة المشارك" className="space-y-2">
              {shareOptions.map((o) => (
                <button key={o.id} type="button" role="radio" aria-checked={shareChoice === o.id} disabled={o.disabled} onClick={() => setShareChoice(o.id)}
                  className={cx("press flex w-full items-start gap-3 rounded-2xl border p-3 text-start disabled:opacity-50", shareChoice === o.id ? "border-teal-700 bg-teal-50" : "border-sand-200 bg-surface")}>
                  <span aria-hidden className={cx("mt-1 grid size-5 shrink-0 place-items-center rounded-full border-2", shareChoice === o.id ? "border-teal-700" : "border-sand-300")}>{shareChoice === o.id && <span className="size-2.5 rounded-full bg-teal-700" />}</span>
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink-900">{o.title}</span>
                    <span className="block text-xs text-ink-500">{o.hint}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <Button variant="danger" className="flex-1" disabled={!shareChoice} onClick={confirmRemove}>تأكيد الحذف</Button>
              <Button variant="secondary" onClick={() => { setRemoving(null); setShareChoice(null); }}>إلغاء</Button>
            </div>
            {!shareChoice && <p className="text-xs text-ink-500">اختر وش نسوي بحصته عشان تقدر تحذفه.</p>}
          </div>
        )}
      </Sheet>
      <PaidBySheet name={paidPerson?.displayName ?? ""} paid={paidPerson ? paidBy(shown, paidPerson.id) : null} currency={event.baseCurrency} onClose={() => setPaidOf(null)} />
      {locked && <p className="rounded-xl bg-sand-100 px-3 py-2 text-xs text-ink-700">هذا الشهر مقفل. أعد فتحه لتعديل المشاركين.</p>}
      {!locked && !readOnly && <Card className="p-4">
        <SectionTitle hint={monthKey ? `يدخل المصروف المشترك من ${formatMonth(monthKey)} وما بعده` : "ابحث برقم الجوال أو الاسم — ستظهر الرحلة تلقائياً في حسابه عند تسجيله بنفس الرقم"}>إضافة مشارك</SectionTitle>
        <div className="flex items-center gap-2">
          <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder={homeCountry() === "966" ? "05xxxxxxxx أو اسم الشخص" : "رقم الجوال أو اسم الشخص"} className="min-w-0 flex-1" />
          {canPick && (
            <button
              type="button"
              onClick={fromContacts}
              className="press inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-50"
            >
              <Icon name="users" size={14} />
              من الجهات
            </button>
          )}
        </div>
        <div className="mt-2 space-y-1.5">
          {searching && <p className="text-xs text-ink-500">جارٍ البحث…</p>}
          {results.map((r) => (
            <button
              key={(r.profileId ?? "") + (r.phoneNormalized ?? r.displayName)}
              onClick={() => addContact(r)}
              disabled={alreadyIn(r.phoneNormalized)}
              className="flex w-full items-center justify-between rounded-xl border border-sand-200 px-3 py-2 text-start hover:border-teal-600 disabled:opacity-50"
            >
              <span>
                <span className="block text-sm font-semibold">{r.displayName}</span>
                <span className="num block text-xs text-ink-500">{formatPhoneDisplay(r.phoneNormalized)}</span>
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
      </Card>}
      {!locked && !readOnly && storage.mode === "cloud" && event.ownerId === profile.id && <JoinLink eventId={event.id} eventName={event.name} has={alreadyIn} onAdd={addPeople} notify={notify} />}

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
            const paid = paidBy(shown, p.id);
            return (
              <li key={p.id} className="px-4 py-3">
                <div className="flex items-start gap-3">
                <Avatar name={p.displayName} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                    <bdi className="min-w-0 break-words">{p.displayName}</bdi>
                    {isMe && <Badge tone="teal">أنت</Badge>}
                    {isOwner && <Badge tone="saffron">المنظّم</Badge>}
                    {!p.profileId && p.phoneNormalized && <Badge>{waiting.of(p.id) ? "بانتظار موافقتك" : "بانتظار التسجيل"}</Badge>}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-500">
                    {p.phoneNormalized ? <span className="num">{formatPhoneDisplay(p.phoneNormalized)}</span> : "ضيف بالاسم"}
                  </p>
                  {!p.profileId && waiting.of(p.id) && (
                    <ApprovePerson pending={waiting.of(p.id)!} notify={notify} onApproved={(w) => { waiting.drop(w.rowId); updateParticipant(p.id, { profileId: w.person }); }} />
                  )}
                  {!p.profileId && p.phoneNormalized && !isMe && !waiting.of(p.id) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-ink-500">ادعه:</span>
                      <button type="button" onClick={() => invite(p, "wa")} className="press rounded-full bg-sand-100 px-3 py-1 text-xs font-semibold text-teal-800">
                        واتساب
                      </button>
                      <button type="button" onClick={() => invite(p, "sms")} className="press rounded-full bg-sand-100 px-3 py-1 text-xs font-semibold text-teal-800">
                        رسالة
                      </button>
                    </div>
                  )}
                  {(paid.count > 0 || paid.transfers.length > 0) && (
                    <button type="button" onClick={() => setPaidOf(p.id)} aria-haspopup="dialog" className="press mt-1.5 inline-flex min-h-10 max-w-full items-center gap-2 rounded-full bg-sand-100 px-3.5 text-xs text-ink-700">
                      <span>دفع <b className="num font-semibold text-ink-900">{formatMoney(paid.total, event.baseCurrency)}</b></span>
                      <span className="font-semibold text-teal-800">التفاصيل</span>
                    </button>
                  )}
                  {canSetAccess && !isOwner && (
                    <div className="mt-2 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-ink-700">الصلاحية</span>
                        <div className="inline-flex rounded-full bg-sand-100 p-0.5 text-xs" role="radiogroup" aria-label={`صلاحية ${p.displayName}`}>
                          {([["edit", "تعديل"], ["view", "مشاهدة فقط"]] as const).map(([v, label]) => {
                            const on = (p.access ?? "edit") === v;
                            return (
                              <button
                                key={v}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                disabled={locked}
                                onClick={() => {
                                  if (on) return;
                                  updateParticipant(p.id, { access: v });
                                  notify(v === "view" ? `${p.displayName} صار يشوف بس` : `${p.displayName} يقدر يعدّل`);
                                }}
                                className={cx("min-h-9 whitespace-nowrap rounded-full px-3 py-1 font-semibold transition disabled:opacity-50", on ? "bg-surface text-teal-800 shadow-sm" : "text-ink-500")}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      {!p.profileId && !p.phoneNormalized && !locked && (
                        <GuestPhone
                          name={p.displayName}
                          taken={alreadyIn}
                          storage={storage}
                          profile={profile}
                          notify={notify}
                          onLink={(phoneNormalized, profileId) => {
                            updateParticipant(p.id, { phoneNormalized, ...(profileId ? { profileId } : {}) });
                            notify(profileId ? `${p.displayName} ارتبط بحسابه` : `أُضيف رقم ${p.displayName}، ويرتبط لما يسجّل`);
                          }}
                        />
                      )}
                    </div>
                  )}
                  {!canSetAccess && p.access === "view" && !isOwner && <p className="text-2xs text-ink-500"><Icon name="eye" size={12} /> مشاهدة فقط</p>}
                  {changedHere(p) && monthKey && (
                    <p className="text-xs text-teal-700">
                      كانت {weightIn(bundle.participants.find((x) => x.id === p.id)!, prevMonthKey(monthKey))} قبل {formatMonth(monthKey)}
                    </p>
                  )}
                </div>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 ps-[3.25rem]">
                <div className="flex items-center gap-1.5" aria-label="الحصص">
                  <span className="me-1 whitespace-nowrap text-xs font-semibold text-ink-700">{event.type==="project"?(p.weight?"حصة مالية":"خارج التقسيم"):"الحصة"}</span>
                  <button
                    className="grid h-8 w-8 place-items-center rounded-lg bg-sand-100 font-bold disabled:opacity-40"
                    onClick={() => changeWeight(p, Math.max(0, Math.round((p.weight - 0.5) * 2) / 2))}
                    disabled={locked || readOnly || p.weight <= 0}
                    aria-label="إنقاص الحصة"
                  >
                    −
                  </button>
                  <span className={cx("num w-9 text-center text-sm font-bold", p.weight === 0 && "text-ink-500")}>{p.weight}</span>
                  <button
                    className="grid h-8 w-8 place-items-center rounded-lg bg-sand-100 font-bold disabled:opacity-40"
                    onClick={() => changeWeight(p, Math.round((p.weight + 0.5) * 2) / 2)}
                    disabled={locked || readOnly}
                    aria-label="زيادة الحصة"
                  >
                    +
                  </button>
                </div>
                {event.type === "trip" && !readOnly && (
                  <details className="text-xs">
                    <summary className="cursor-pointer whitespace-nowrap font-semibold text-teal-800">{p.activeFrom || p.activeTo ? "حضور جزئي" : "الحضور"}</summary>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <label>وصل<input type="date" className="block w-full rounded-lg border bg-transparent p-1.5" value={/^\d{4}-\d{2}-\d{2}$/.test(p.activeFrom ?? "") ? p.activeFrom! : ""} min={event.startDate ?? undefined} max={event.endDate ?? undefined} disabled={locked} onChange={(e) => updateParticipant(p.id, { activeFrom: e.target.value || null })} /></label>
                      <label>غادر<input type="date" className="block w-full rounded-lg border bg-transparent p-1.5" value={/^\d{4}-\d{2}-\d{2}$/.test(p.activeTo ?? "") ? p.activeTo! : ""} min={event.startDate ?? undefined} max={event.endDate ?? undefined} disabled={locked} onChange={(e) => updateParticipant(p.id, { activeTo: e.target.value || null })} /></label>
                    </div>
                    <p className="mt-1 text-ink-500">المصاريف اللي تاريخها قبل وصوله أو بعد مغادرته ما تنقسم عليه.</p>
                  </details>
                )}
                {!isOwner && !locked && !readOnly && (
                  <button onClick={() => remove(p)} className="-me-2 min-h-10 shrink-0 whitespace-nowrap px-2 text-xs text-over-600 hover:underline" aria-label={`${monthKey ? "إخراج" : "حذف"} ${p.displayName}`}>
                    {monthKey ? "إخراج" : "حذف"}
                  </button>
                )}
                </div>
              </li>
            );
          })}
        </ul>
        {removedCount > 0 && <p className="border-t border-sand-100 px-4 py-2 text-xs text-ink-500">{tr("المحذوفين ({n}) ما يطلعون هنا. يبقى اسمهم على البنود اللي دفعوها، وفي التسوية لو لهم أو عليهم مبلغ.", { n: removedCount })}</p>}
        <p className="border-t border-sand-100 px-4 py-2 text-xs text-ink-500">الحصة: 1 للفرد، 2 أو 3 للعائلة. الحصة 0 تعني عدم المشاركة في التكاليف.
          {monthKey && ` تغيير الحصة يسري من ${formatMonth(monthKey)} وما بعده، والشهور السابقة تبقى كما هي.`}</p>
      </Card>
    </div>
  );
}

/** ضيف بالاسم فقط: الصلاحية تسري عليه لما يدخل برقمه، فنعطي المنظّم مكان يضيف رقمه */
function GuestPhone({
  name,
  taken,
  storage,
  profile,
  notify,
  onLink,
}: {
  name: string;
  taken: (ph: string | null) => boolean;
  storage: StorageAdapter;
  profile: Profile;
  notify: (msg: string) => void;
  onLink: (phoneNormalized: string, profileId: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open) {
    return (
      <p className="text-xs text-ink-500">
        ضيف بالاسم، ما يقدر يدخل الحدث بنفسه.{" "}
        <button type="button" onClick={() => setOpen(true)} className="min-h-9 font-semibold text-teal-700 hover:underline">
          أضف رقم جواله
        </button>
      </p>
    );
  }
  const save = async () => {
    const ph = normalizePhone(value, homeCountry());
    if (!ph || !isValidPhone(ph)) return notify("تحقق من الرقم (مثال: 0501234567)");
    if (taken(ph)) return notify("هذا الرقم مضاف مسبقاً");
    setBusy(true);
    try {
      const found = await storage.searchContacts(ph, profile).catch(() => []);
      onLink(ph, found.find((r) => r.phoneNormalized === ph && r.profileId && r.linkable !== false)?.profileId ?? null);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex gap-2" dir="ltr">
      <TextInput
        value={value}
        onChange={(e) => setValue(toLatinDigits(e.target.value))}
        inputMode="tel"
        type="tel"
        dir="ltr"
        placeholder={homeCountry() === "966" ? "05x xxx xxxx" : "رقم الجوال"}
        aria-label={`رقم جوال ${name}`}
        className="h-9 min-w-0 flex-1 text-left"
        autoFocus
      />
      <Button size="sm" className="h-9 shrink-0" onClick={() => void save()} disabled={busy}>
        {busy ? "…" : "حفظ"}
      </Button>
    </div>
  );
}

