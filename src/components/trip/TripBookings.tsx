"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SUPPORTED_CURRENCIES, type Booking, type BookingKind, type CategoryKey, type EventBundle, type ExpenseItem } from "@/types/budget";
import { applyBookingFill, legTitle, normalizeBooking, type BookingLeg, type RawBooking } from "@/lib/bookingParse";
import { getSupabase } from "@/lib/supabase";
import { langHeaders } from "@/lib/i18n";
import { useRate } from "../budget/useRate";
import { BOOKING_KINDS, MAX_BOOKINGS, checkBooking, cityRoute, cityStays, looksPaid, mergeLegBookings, setItemPaid, bookingTitle, routeText, stripMarks, nightsWithoutHotel, sortBookings, ticketRoute } from "@/lib/bookings";
import { createItem } from "@/lib/factory";
import { formatDate, formatMoney, parseAmountInput } from "@/lib/format";
import { photoStore } from "@/lib/photoStore";
import { BOOKINGS_PENDING_EVENT } from "@/lib/storage";
import { ask } from "@/lib/dialog";
import { nowIso, uuid } from "@/lib/ids";
import { organizerOf } from "@/lib/accounting";
import { t } from "@/lib/i18n";
import { Button, Field, Sheet, TextInput, Select, cx, copyText } from "../ui";
import { Icon, type IconName } from "../Icon";

const CATEGORY: Record<BookingKind, CategoryKey> = { flight: "transport", car: "transport", hotel: "lodging", ticket: "activities", other: "supplies" };
const blank = (kind: BookingKind = "hotel"): Booking => ({ id: uuid(), kind, title: "", city: "", fromCity: null, startDate: "", startTime: null, endDate: null, endTime: null, confirmation: null, provider: null, notes: null, attachment: null, itemId: null });
const kindOf = (k: BookingKind) => BOOKING_KINDS.find((x) => x.id === k)!;

/** الحجوزات والمدن في الرحلة: طيران وفنادق وتذاكر وسيارات، مع مستند الحجز وربطه ببند في الميزانية */
export function TripBookings({ bundle, readOnly, mode, onChange }: { bundle: EventBundle; readOnly: boolean; mode: string; onChange: (b: EventBundle) => void }) {
  const { event } = bundle;
  // تذاكر قديمة انحفظت حجزًا لكل مسار تظهر حجزًا واحدًا، وتنحفظ كذا مع أول تعديل
  const list = useMemo(() => sortBookings(mergeLegBookings(event.bookings ?? [])), [event.bookings]);
  const [draft, setDraft] = useState<Booking | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState<{ error: string; field: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, say] = useState("");
  const [pending, setPending] = useState(false);
  const [reading, setReading] = useState(false);
  const [filled, setFilled] = useState<Set<string>>(new Set());
  const [readMsg, setReadMsg] = useState("");
  const [paste, setPaste] = useState<string | null>(null);
  const [currency, setCurrency] = useState(event.baseCurrency);
  // التذكرة متعددة المسارات: الأول في النموذج، والباقي يتحفظ معه
  const [legs, setLegs] = useState<BookingLeg[]>([]);
  // مدفوع: البند يتسجل مصروفًا فعليًا باسم الدافع، وإلا يبقى مخططًا
  const [paid, setPaid] = useState(false);
  const [payer, setPayer] = useState<string>("");
  const people = bundle.participants.filter((p) => !p.removedAt);
  const { rate, hint: rateHint } = useRate(currency, event.baseCurrency);
  const fileRef = useRef<HTMLInputElement>(null);
  const store = useMemo(() => photoStore(mode, event.id, { max: 900, quality: 0.7 }), [mode, event.id]);

  useEffect(() => {
    const on = () => setPending(true);
    window.addEventListener(BOOKINGS_PENDING_EVENT, on);
    return () => window.removeEventListener(BOOKINGS_PENDING_EVENT, on);
  }, []);

  const route = cityRoute(list);
  const stays = cityStays(list);
  const gaps = nightsWithoutHotel(list, event.startDate, event.endDate);
  const fmt = (n: number) => formatMoney(n, event.baseCurrency);
  const itemOf = (id?: string | null) => (id ? bundle.items.find((i) => i.id === id) : undefined);

  const open = (b: Booking | null) => {
    setErr(null);
    setAmount("");
    setFilled(new Set());
    setReadMsg("");
    setPaste(null);
    setCurrency(event.baseCurrency);
    setLegs(b?.kind === "flight" && b.legs && b.legs.length > 1 ? b.legs : []);
    const linked = b?.itemId ? bundle.items.find((i) => i.id === b.itemId) : undefined;
    setPaid(linked?.status === "paid");
    setPayer(linked?.paidByParticipantId ?? organizerOf(bundle)?.id ?? bundle.participants[0]?.id ?? "");
    setIsNew(!b);
    setDraft(b ? { ...b, title: bookingTitle(b) } : { ...blank(), startDate: event.startDate ?? "" });
  };
  const patch = (x: Partial<Booking>) => setDraft((d) => (d ? { ...d, ...x } : d));

  const save = () => {
    if (!draft) return;
    const multi = draft.kind === "flight" && legs.length > 1;
    const clean: Booking = {
      ...draft,
      title: draft.title.trim(),
      // التذكرة بأكثر من مسار: المدن من المسارات نفسها (أول إقلاع وآخر وصول)
      city: multi ? legs[legs.length - 1].city : draft.city.trim(),
      fromCity: multi ? legs[0].fromCity ?? null : draft.kind === "flight" ? draft.fromCity?.trim() || null : null,
      confirmation: draft.confirmation?.trim() || null,
      provider: draft.provider?.trim() || null,
      notes: draft.notes?.trim() || null,
      startTime: draft.startTime || null,
      endDate: draft.endDate || null,
      endTime: draft.endTime || null,
      legs: draft.kind === "flight" && legs.length > 1 ? legs : null,
    };
    const bad = checkBooking(clean);
    if (bad) {
      setErr(bad);
      requestAnimationFrame(() => document.getElementById("bk-" + bad.field)?.focus());
      return;
    }
    const value = amount.trim() ? parseAmountInput(amount) : null;
    if (amount.trim() && (value == null || value <= 0)) {
      setErr({ error: "المبلغ غير صحيح", field: "amount" });
      return;
    }
    let items = bundle.items;
    if (value && !clean.itemId) {
      const foreign = currency !== event.baseCurrency;
      const item = createItem(event, { title: clean.title, vendor: clean.provider, categoryKey: CATEGORY[clean.kind], plannedAmount: value, status: paid ? "paid" : "planned", ...(paid ? { actualAmount: value, paidByParticipantId: payer || null } : {}), dueDate: clean.startDate, ...(foreign ? { currency, ...(rate ? { exchangeRate: rate } : {}) } : {}) });
      items = [...items, item];
      clean.itemId = item.id;
    } else if (clean.itemId) {
      const now = nowIso();
      items = items.map((i) => (i.id === clean.itemId ? setItemPaid(i, paid, payer || null, now) : i));
    }
    const others = list.filter((b) => b.id !== clean.id);
    if (isNew && others.length >= MAX_BOOKINGS) {
      setErr({ error: t("الحد {n} حجزًا للرحلة", { n: MAX_BOOKINGS }), field: "title" });
      return;
    }
    onChange({ ...bundle, items, event: { ...event, bookings: [...others, clean] } });
    setDraft(null);
    say(clean.legs ? t("حُفظت التذكرة بـ {n} مسارات", { n: clean.legs.length }) : t("حُفظ «{x}»", { x: clean.title }));
  };

  const remove = async (b: Booking) => {
    if (!(await ask(t("حذف حجز «{x}»؟ البند المرتبط في الميزانية يبقى كما هو.", { x: b.title }), { danger: true, ok: "حذف" }))) return;
    const rest = list.filter((x) => x.id !== b.id);
    onChange({ ...bundle, event: { ...event, bookings: rest } });
    setDraft(null);
  };

  // القراءة التلقائية: نرسل المستند أو نص الإيميل للقارئ الذكي ونعبّي الخانات للمراجعة قبل الحفظ
  const readBooking = async (input: { file?: File; text?: string }) => {
    setReadMsg("");
    const token = (await getSupabase()?.auth.getSession().catch(() => null))?.data.session?.access_token;
    if (!token) { setReadMsg(t("التعبئة التلقائية تحتاج حسابًا سحابيًا. عبّي الخانات يدويًا.")); return; }
    setReading(true);
    try {
      const form = new FormData();
      if (input.file) {
        let f: Blob = input.file;
        if (input.file.type.startsWith("image/")) {
          const { compressImage } = await import("@/lib/media");
          f = (await compressImage(input.file, 1800, 0.85)).blob;
        }
        form.append("file", f, input.file.type === "application/pdf" ? "booking.pdf" : "booking.jpg");
      } else if (input.text) form.append("text", input.text);
      const res = await fetch("/api/parse-booking", { method: "POST", headers: { Authorization: "Bearer " + token, ...langHeaders() }, body: form, signal: AbortSignal.timeout(58000) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setReadMsg(t(typeof data.error === "string" ? data.error : "تعذّر قراءة الحجز")); return; }
      const fill = normalizeBooking(data as RawBooking, { travelers: t("المسافرون"), status: t("الحالة") }, SUPPORTED_CURRENCIES);
      if (!fill.filled.length) { setReadMsg(t("ما لقيت بيانات حجز في المستند. عبّي الخانات يدويًا.")); return; }
      setDraft((d) => {
        if (!d) return d;
        const next = applyBookingFill(d, fill);
        // التذكرة متعددة المسارات حجز واحد يتسمى بمسارها كامل
        return fill.legs.length ? { ...next, title: ticketRoute(fill.legs) || next.title } : next;
      });
      if (fill.amount) {
        setAmount(fill.amount);
        patch({ itemId: null });
        setCurrency(fill.currency && (SUPPORTED_CURRENCIES as string[]).includes(fill.currency) ? fill.currency : event.baseCurrency);
      }
      setLegs(fill.legs);
      if (looksPaid((data as RawBooking).status)) setPaid(true);
      setFilled(new Set(fill.filled));
      setErr(null);
      const parts = [t("عبّينا {n} خانات من المستند. راجعها وعدّل اللي تبي قبل الحفظ.", { n: fill.filled.length })];
      if (fill.legs.length) parts.push(t("التذكرة فيها {n} مسارات، وتنحفظ كلها.", { n: fill.legs.length }));
      if (fill.unsupportedCurrency) parts.push(t("السعر بعملة {c} وهي مو ضمن عملات التطبيق، فما عبّينا المبلغ. اكتبه بعملة من القائمة.", { c: fill.unsupportedCurrency }));
      setReadMsg(parts.join(" "));
    } catch {
      setReadMsg(t("تعذّر قراءة الحجز"));
    } finally {
      setReading(false);
    }
  };

  const attach = async (file?: File) => {
    if (!file || !draft) return;
    void readBooking({ file });
    setBusy(true);
    setErr(null);
    try {
      let img = file;
      if (file.type === "application/pdf") {
        const { pdfFirstPage } = await import("@/lib/pdfImage");
        img = await pdfFirstPage(file);
      } else if (!file.type.startsWith("image/")) throw new Error("اختر صورة أو PDF");
      const path = await store.upload(img);
      patch({ attachment: path });
    } catch (e) {
      setErr({ error: e instanceof Error ? e.message : "تعذّر رفع الملف", field: "attachment" });
    } finally {
      setBusy(false);
    }
  };
  const view = async (path: string) => {
    try {
      window.open(await store.open(path), "_blank", "noopener");
    } catch {
      say("تعذّر فتح المستند");
    }
  };

  const linkable = bundle.items.filter((i) => !i.monthKey);
  const hl = (f: string) => (filled.has(f) ? "ring-2 ring-teal-600/40 bg-teal-50/60" : undefined);
  const kindLabel = (b: Booking) => kindOf(b.kind).label;
  const legWhen = (l: BookingLeg) => formatDate(l.startDate) + (l.startTime ? " " + l.startTime : "") + (l.endTime ? " ← " + (l.endDate && l.endDate !== l.startDate ? formatDate(l.endDate) + " " : "") + l.endTime : "");
  const when = (b: Booking) => {
    const s = formatDate(b.startDate) + (b.startTime ? " " + b.startTime : "");
    if (!b.endDate || b.endDate === b.startDate) return s;
    return s + " ← " + formatDate(b.endDate) + (b.endTime ? " " + b.endTime : "");
  };

  return (
    <details className="frame rounded-[22px] p-4" open={list.length > 0 || undefined}>
      <summary className="flex cursor-pointer list-none items-center gap-2 font-bold [&::-webkit-details-marker]:hidden">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-50 text-teal-800"><Icon name="plane" size={18} /></span>
        <span className="flex-1">الحجوزات والمدن</span>
        {list.length > 0 && <span className="rounded-full bg-sand-100 px-2 py-0.5 text-2xs text-ink-700">{list.length}</span>}
        <span className="summary-chev text-ink-500" aria-hidden="true" />
      </summary>
      <div className="mt-3 space-y-3 text-sm">
        {pending && <p role="alert" className="rounded-xl bg-saffron-100 p-2 text-xs text-saffron-800">الحجوزات تحتاج تحديث قاعدة البيانات، فما انحفظت في حسابك بعد. باقي الرحلة انحفظ عادي.</p>}
        {route.length > 1 && (
          <p className="flex flex-wrap items-center gap-1 text-xs text-ink-700" aria-label="مسار المدن">
            {route.map((c, i) => (
              <span key={i} className="flex items-center gap-1">
                {i > 0 && <span aria-hidden className="text-ink-500">←</span>}
                <span className="rounded-full bg-teal-50 px-2 py-0.5 font-semibold text-teal-900" translate="no">{c}</span>
              </span>
            ))}
          </p>
        )}
        {stays.length > 0 && (
          <ul className="grid grid-cols-2 gap-2">
            {stays.map((s, i) => (
              <li key={i} className="rounded-xl bg-white p-2 text-xs">
                <b className="block truncate" translate="no">{s.city}</b>
                <span className="text-ink-500">{t("{n} ليالٍ", { n: s.nights })} · {formatDate(s.from)}</span>
              </li>
            ))}
          </ul>
        )}
        {gaps.length > 0 && <p className="text-xs text-saffron-800">{t("ليالٍ بلا فندق: {d}", { d: gaps.slice(0, 4).map((d) => formatDate(d)).join("، ") + (gaps.length > 4 ? "…" : "") })}</p>}

        {!list.length && <p className="text-xs text-ink-500">سجّل الطيران والفنادق والتذاكر، وتظهر المدن وأيام الإقامة تلقائيًا، وكل حجز في يومه في يومية الرحلة.</p>}

        <ul className="space-y-2">
          {list.map((b) => {
            const item = itemOf(b.itemId);
            return (
              <li key={b.id} className="rounded-xl border border-sand-200 bg-white p-2.5">
                <div className="flex items-start gap-2">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-sand-100 text-teal-800" aria-label={kindLabel(b)}><Icon name={kindOf(b.kind).icon as IconName} size={16} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold" translate="no">{bookingTitle(b)}</p>
                    {!(b.kind === "flight" && b.legs && b.legs.length > 1) && <p className="text-xs text-ink-500"><span translate="no">{b.kind === "flight" ? routeText([b.fromCity, b.city]) : b.city}</span> · <bdi>{when(b)}</bdi></p>}
                    {b.kind === "flight" && b.legs && b.legs.length > 1 && (
                      <ol aria-label={t("مسارات التذكرة")} className="mt-1.5 space-y-1 border-s-2 border-teal-600/30 ps-2">
                        {b.legs.map((l, i) => (
                          <li key={i} className="text-xs">
                            <b className="block break-words text-ink-900" translate="no">{legTitle(l)}</b>
                            <span className="block text-ink-500">{legWhen(l)}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                    {(b.confirmation || item) && (
                      <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs">
                        {b.confirmation && (
                          <button type="button" className="text-teal-800 underline-offset-2 hover:underline" onClick={async () => say((await copyText(b.confirmation!)) ? t("نُسخ رقم الحجز") : "")}>
                            {t("رقم الحجز")} <bdi translate="no">{b.confirmation}</bdi>
                          </button>
                        )}
                        {item && <span className="text-ink-700">{item.actualAmount != null ? fmt(item.actualAmount) : fmt(item.plannedAmount)}</span>}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {b.attachment && (
                      <button type="button" className="press grid h-9 w-9 place-items-center rounded-lg text-teal-800 hover:bg-teal-50" aria-label={t("مستند الحجز")} onClick={() => view(b.attachment!)}>
                        <Icon name="file" size={17} />
                      </button>
                    )}
                    {!readOnly && (
                      <button type="button" className="press grid h-9 w-9 place-items-center rounded-lg text-teal-800 hover:bg-teal-50" aria-label={t("تعديل {x}", { x: stripMarks(bookingTitle(b)) })} onClick={() => open(b)}>
                        <Icon name="pen" size={16} />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        {!readOnly && (
          <Button variant="secondary" className="w-full" onClick={() => open(null)}>
            + حجز
          </Button>
        )}
        {msg && <p role="status" className="text-xs text-ink-700">{msg}</p>}
      </div>

      <Sheet open={!!draft} onClose={() => setDraft(null)} title={isNew ? "حجز جديد" : "تعديل الحجز"}>
        {draft && (
          <div className="space-y-3">
            <div className="space-y-2 rounded-2xl bg-teal-50 p-3">
              <p className="text-sm font-bold text-teal-900">عبّي الحجز تلقائيًا</p>
              <p className="text-xs text-ink-700">نقرأ السعر ورقم الحجز والتواريخ والجهة والمسافرين والحالة من تأكيد الحجز، وتراجعها قبل الحفظ.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" disabled={busy || reading} onClick={() => fileRef.current?.click()}><Icon name="upload" size={15} /> صورة أو PDF</Button>
                <Button type="button" size="sm" variant="secondary" disabled={reading} onClick={() => setPaste(paste === null ? "" : null)}><Icon name="clipboard" size={15} /> نص الإيميل</Button>
              </div>
              {paste !== null && (
                <div className="space-y-2">
                  <textarea aria-label="نص إيميل الحجز" className="min-h-28 w-full rounded-xl border border-sand-200 bg-white p-2 text-sm" value={paste} maxLength={20000} placeholder="الصق نص إيميل تأكيد الحجز هنا" onChange={(e) => setPaste(e.target.value)} />
                  <Button type="button" size="sm" disabled={reading || !paste.trim()} onClick={() => void readBooking({ text: paste })}>اقرأ الإيميل</Button>
                </div>
              )}
              {reading && <p role="status" className="flex items-center gap-2 text-xs font-semibold text-teal-900"><span className="size-4 animate-spin rounded-full border-2 border-teal-700 border-t-transparent" />جارٍ قراءة الحجز…</p>}
              {!reading && readMsg && <p role="status" className="text-xs font-semibold text-teal-900">{readMsg}</p>}
            </div>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="نوع الحجز">
              {BOOKING_KINDS.map((k) => (
                <button key={k.id} type="button" role="radio" aria-checked={draft.kind === k.id} onClick={() => patch({ kind: k.id })} className={cx("press flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm", draft.kind === k.id ? "border-teal-800 bg-teal-800 text-white" : "border-sand-200 bg-surface text-ink-700")}>
                  <Icon name={k.icon as IconName} size={15} />
                  {k.label}
                </button>
              ))}
            </div>
            {legs.length > 1 && draft.kind === "flight" && (
              <section aria-label={t("مسارات التذكرة")} className="rounded-2xl border border-sand-200 p-3">
                <p className="text-sm font-bold text-ink-900">{t("مسارات التذكرة ({n})", { n: legs.length })}</p>
                <p className="text-xs text-ink-500">التذكرة تنحفظ حجزًا واحدًا بسعرها الإجمالي، وكل مسار يظهر بتاريخه ووقته في يومية الرحلة.</p>
                <ol className="mt-2 space-y-1.5">
                  {legs.map((l, i) => (
                    <li key={i} className="flex items-center justify-between gap-2 rounded-xl bg-sand-50 px-2.5 py-2 text-sm">
                      <span className="min-w-0">
                        <b className="block break-words">{i + 1}. {legTitle(l)}</b>
                        <span className="block text-xs text-ink-500">{legWhen(l)}</span>
                      </span>
                      {i > 0 && <button type="button" aria-label={t("حذف المسار {n}", { n: i + 1 })} className="press grid size-9 shrink-0 place-items-center rounded-lg text-ink-500" onClick={() => setLegs(legs.filter((_, j) => j !== i))}>✕</button>}
                    </li>
                  ))}
                </ol>
              </section>
            )}
            <Field label="الاسم" error={err?.field === "title" ? err.error : undefined} errorId="bk-title-err">
              <TextInput id="bk-title" className={hl("title")} value={draft.title} maxLength={120} aria-invalid={err?.field === "title"} placeholder={draft.kind === "flight" ? "مثال: رحلة الرياض أبها" : draft.kind === "hotel" ? "مثال: فندق المطل" : "مثال: تذكرة الحديقة"} onChange={(e) => patch({ title: e.target.value })} />
            </Field>
            {draft.kind === "flight" && legs.length > 1 ? (
              <div className="rounded-xl bg-sand-50 px-3 py-2">
                <p className="text-xs text-ink-500">مسار التذكرة كاملًا</p>
                <ol className="mt-1 space-y-0.5 text-sm font-semibold text-ink-900" translate="no">
                  {ticketRoute(legs).split(" · ").map((r, i) => <li key={i} className="flex flex-wrap items-baseline gap-x-1.5">{stripMarks(r).split(" ← ").map((c, j) => <span key={j} className="inline-flex items-baseline gap-x-1.5">{j > 0 && <span aria-hidden className="text-ink-500">←</span>}<bdi>{c}</bdi></span>)}</li>)}
                </ol>
                <p className="mt-1 text-xs text-ink-500">المدن تتحدث من المسارات فوق.</p>
              </div>
            ) : <>
            {draft.kind === "flight" && (
              <Field label="من مدينة (اختياري)">
                <TextInput id="bk-fromCity" className={hl("fromCity")} value={draft.fromCity ?? ""} onChange={(e) => patch({ fromCity: e.target.value })} />
              </Field>
            )}
            <Field label={draft.kind === "flight" ? "إلى مدينة" : "المدينة"} error={err?.field === "city" ? err.error : undefined} errorId="bk-city-err">
              <TextInput id="bk-city" className={hl("city")} value={draft.city} aria-invalid={err?.field === "city"} onChange={(e) => patch({ city: e.target.value })} />
            </Field>
            </>}
            <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
              <Field label={draft.kind === "hotel" ? "الدخول" : draft.kind === "flight" ? "الإقلاع" : "التاريخ"} error={err?.field === "startDate" ? err.error : undefined} errorId="bk-startDate-err">
                <TextInput id="bk-startDate" className={hl("startDate")} type="date" value={draft.startDate} aria-invalid={err?.field === "startDate"} onChange={(e) => patch({ startDate: e.target.value })} />
              </Field>
              <Field label="الوقت" error={err?.field === "startTime" ? err.error : undefined}>
                <TextInput id="bk-startTime" className={hl("startTime")} type="time" value={draft.startTime ?? ""} onChange={(e) => patch({ startTime: e.target.value || null })} />
              </Field>
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
              <Field label={draft.kind === "hotel" ? "الخروج" : draft.kind === "flight" ? "الوصول (اختياري)" : "النهاية (اختياري)"} error={err?.field === "endDate" ? err.error : undefined} errorId="bk-endDate-err">
                <TextInput id="bk-endDate" className={hl("endDate")} type="date" value={draft.endDate ?? ""} min={draft.startDate || undefined} aria-invalid={err?.field === "endDate"} onChange={(e) => patch({ endDate: e.target.value || null })} />
              </Field>
              <Field label="الوقت" error={err?.field === "endTime" ? err.error : undefined}>
                <TextInput id="bk-endTime" className={hl("endTime")} type="time" value={draft.endTime ?? ""} onChange={(e) => patch({ endTime: e.target.value || null })} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="رقم الحجز (اختياري)">
                <TextInput id="bk-confirmation" className={hl("confirmation")} dir="ltr" value={draft.confirmation ?? ""} maxLength={60} onChange={(e) => patch({ confirmation: e.target.value })} />
              </Field>
              <Field label="الجهة (اختياري)">
                <TextInput className={hl("provider")} value={draft.provider ?? ""} maxLength={80} placeholder={draft.kind === "flight" ? "الخطوط" : "الموقع أو الشركة"} onChange={(e) => patch({ provider: e.target.value })} />
              </Field>
            </div>
            <Field label="مستند الحجز (صورة أو PDF، اختياري)" error={err?.field === "attachment" ? err.error : undefined}>
              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => fileRef.current?.click()}>
                  {busy ? "أرفع…" : draft.attachment ? "تغيير المستند" : "إرفاق"}
                </Button>
                {draft.attachment && (
                  <>
                    <button type="button" className="text-sm text-teal-800 underline" onClick={() => view(draft.attachment!)}>عرض</button>
                    <button type="button" className="text-sm text-over-600" onClick={() => patch({ attachment: null })}>إزالة</button>
                  </>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={(e) => { void attach(e.target.files?.[0]); e.target.value = ""; }} />
            </Field>
            <Field label="البند في الميزانية">
              <Select value={draft.itemId ?? ""} onChange={(e) => { patch({ itemId: e.target.value || null }); if (e.target.value) setAmount(""); }}>
                <option value="">بدون ربط</option>
                {linkable.map((i: ExpenseItem) => (
                  <option key={i.id} value={i.id}>{i.title} · {fmt(i.actualAmount ?? i.plannedAmount)}</option>
                ))}
              </Select>
            </Field>
            {!draft.itemId && (
              <Field label="أو أضف تكلفته للميزانية (اختياري)" hint={paid ? "يُضاف بند مدفوع بتاريخ الحجز" : "يُضاف بند مخطط بتاريخ الحجز"} error={err?.field === "amount" ? err.error : undefined}>
                <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
                  <TextInput id="bk-amount" className={hl("amount")} inputMode="decimal" dir="ltr" value={amount} placeholder="0" onChange={(e) => setAmount(e.target.value)} />
                  <Select aria-label="عملة المبلغ" className={hl("currency")} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                    {SUPPORTED_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </Select>
                </div>
                {currency !== event.baseCurrency && <p className="mt-1 text-xs text-ink-500">{rate && parseAmountInput(amount) ? "≈ " + fmt((parseAmountInput(amount) ?? 0) * rate) + " · " : ""}{rateHint}</p>}
              </Field>
            )}
            {(draft.itemId || amount.trim()) && (
              <div className="space-y-2 rounded-2xl bg-sand-50 p-3">
                <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
                  <input id="bk-paid" type="checkbox" role="switch" className="size-5 accent-teal-700" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
                  <span className="flex-1">مدفوع</span>
                </label>
                <p className="text-xs text-ink-500">{paid ? "يتسجل في الميزانية مصروفًا مدفوعًا بالسعر الإجمالي." : "يبقى في الميزانية مخططًا لين تدفعه."}</p>
                {paid && people.length > 1 && (
                  <Field label="مين دفع؟">
                    <Select value={payer} onChange={(e) => setPayer(e.target.value)}>
                      {people.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
                    </Select>
                  </Field>
                )}
              </div>
            )}
            <Field label="ملاحظات (اختياري)">
              <TextInput className={hl("notes")} value={draft.notes ?? ""} maxLength={500} onChange={(e) => patch({ notes: e.target.value })} />
            </Field>
            {err && !["title", "city", "startDate", "endDate", "startTime", "endTime", "amount", "attachment"].includes(err.field) && <p role="alert" className="text-xs text-over-600">{err.error}</p>}
            <div className="flex gap-2">
              <Button className="flex-1" disabled={busy} onClick={save}>حفظ</Button>
              {!isNew && <Button variant="secondary" onClick={() => remove(draft)}>حذف</Button>}
            </div>
          </div>
        )}
      </Sheet>
    </details>
  );
}
