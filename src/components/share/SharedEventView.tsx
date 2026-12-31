"use client";

import { netTotals } from "@/lib/income";
import { Mascot, MascotLoader } from "@/components/art/Mascot";
import { BrandSignature } from "@/components/brand/BrandMark";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { EventBundle, ExpenseItem } from "@/types/budget";
import { EVENT_TYPE_ICONS, EVENT_TYPE_LABELS } from "@/types/budget";
import { computeTotals, participantSummary } from "@/lib/accounting";
import { formatDate, formatMoney } from "@/lib/format";
import { decodeBundle } from "@/lib/shareCodec";
import { isNative } from "@/lib/native";
import { getStorage } from "@/lib/storage";
import { buildWhatsAppSummary } from "@/lib/whatsapp";
import { activeParticipants, formatMonth, isMonthly, latestMonthKey, monthView } from "@/lib/monthly";
import { BudgetLedger } from "../budget/BudgetLedger";
import { ItemForm, type ItemDraft } from "../budget/ItemForm";
import { VarianceBar } from "../budget/VarianceBar";
import { HeadVista } from "../visual/HeadVista";
import { SettlementView } from "../qatta/SettlementView";
import { NavBar } from "../NavBar";
import { Badge, Button, Card, EmptyState, Segmented, Select, Sheet, TextInput, copyText, cx, useToast } from "../ui";
import { Glyph, Icon } from "../Icon";

type Source = "storage" | "link";

export function SharedEventView({ token }: { token: string }) {
  const storage = useMemo(() => getStorage(), []);
  const [loaded, setBundle] = useState<EventBundle | null>(null);
  const [source, setSource] = useState<Source>("storage");
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [me, setMe] = useState<string | null>(null);
  const [pickMode, setPickMode] = useState<"name" | "phone">("name");
  const [phoneInput, setPhoneInput] = useState("");
  const [view, setView] = useState<"items" | "qatta">("items");
  const [editing, setEditing] = useState<{ draft: ItemDraft; isNew: boolean } | null>(null);
  const [toast, notify] = useToast();
  const [inApp, setInApp] = useState(false);
  useEffect(() => setInApp(isNative() || window.matchMedia("(display-mode: standalone)").matches), []);
  const meKey = `qatta:share:${token}:me`;

  const load = useCallback(async () => {
    try {
      const b = await storage.getSharedBundle(token);
      if (b) {
        setBundle(b);
        setSource("storage");
        setState("ready");
        return;
      }
    } catch {
      /* نجرب البيانات المضمّنة في الرابط */
    }
    const m = window.location.hash.match(/[#&]d=([^&]+)/);
    const fromLink = m ? await decodeBundle(m[1]) : null;
    if (fromLink && fromLink.event.shareToken === token) {
      setBundle(fromLink);
      setSource("link");
      setState("ready");
    } else {
      setState("missing");
    }
  }, [storage, token]);

  useEffect(() => {
    load();
    setMe(window.localStorage.getItem(meKey));
  }, [load, meKey]);

  const choose = (id: string | null) => {
    setMe(id);
    if (id) window.localStorage.setItem(meKey, id);
    else window.localStorage.removeItem(meKey);
  };

  if (state === "loading") {
    return <div className="grid min-h-dvh place-items-center"><MascotLoader /></div>;
  }
  if (state === "missing" || !loaded) {
    return (
      <div className="mx-auto max-w-md px-4 py-20">
        <EmptyState art={<Mascot mood="think" size={140} className="mx-auto" />} title="الرابط غير صالح أو انتهت صلاحيته">اطلب من منظّم الحدث إرسال رابط جديد.</EmptyState>
        <p className="mt-2 text-center text-sm leading-relaxed text-ink-700">
          حسبة تطبيق لتخطيط ميزانية الرحلات والمناسبات وتقسيم المصاريف بين الأصحاب بأقل عدد من التحويلات.
        </p>
        <div className="mt-5 grid gap-2">
          <a href="/" className="btn-primary press inline-flex min-h-12 items-center justify-center rounded-[14px] px-4 font-semibold">افتح حسبة</a>
          <a href="/privacy" className="press inline-flex min-h-11 items-center justify-center rounded-[14px] bg-sand-100 px-4 text-sm font-semibold text-teal-900">كيف نحمي بياناتك</a>
        </div>
      </div>
    );
  }

  // القطة الشهرية: الرابط يعرض آخر شهر، والمصروف الجديد يُسجّل عليه
  const monthKey = isMonthly(loaded) ? latestMonthKey(loaded) : undefined;
  const bundle = monthKey ? monthView(loaded, monthKey) : loaded;
  const { event, participants } = bundle;
  const cur = event.baseCurrency;
  const totals = computeTotals(bundle);
  const canEdit = event.sharePermission === "edit" && source === "storage";
  const meValid = me && participants.some((p) => p.id === me) ? me : null;
  const mine = meValid ? participantSummary(bundle, meValid) : null;
  const name = (id: string) => participants.find((p) => p.id === id)?.displayName ?? "—";

  const pickByPhone = async () => {
    let id: string | null;
    try {
      id = await storage.matchSharedParticipant(token, phoneInput);
    } catch (e) {
      return notify(e instanceof Error ? e.message : "تعذّر البحث عن الرقم");
    }
    const p = participants.find((x) => x.id === id);
    if (p) {
      choose(p.id);
      notify(`أهلاً ${p.displayName}`);
    } else notify("الرقم غير موجود في قائمة المشاركين");
  };

  const saveItem = async (item: ExpenseItem) => {
    try {
      await storage.sharedSaveItem(token, item);
      setBundle((b) => (b ? { ...b, items: b.items.some((i) => i.id === item.id) ? b.items.map((i) => (i.id === item.id ? item : i)) : [...b.items, item] } : b));
      notify("تم الحفظ");
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذّر الحفظ");
      load();
    }
  };

  const deleteItem = async (id: string) => {
    try {
      await storage.sharedDeleteItem(token, id);
      setBundle((b) => (b ? { ...b, items: b.items.filter((i) => i.id !== id) } : b));
      notify("حُذف البند");
    } catch (e) {
      notify(e instanceof Error ? e.message : "تعذّر الحذف");
    }
  };

  return (
    <div className="in-scene min-h-dvh pb-24">
      <HeadVista bundle={bundle} totals={totals} />
      <header className="safe-top event-head px-5 pb-1 pt-7">
        <div className="relative mx-auto mb-3 max-w-3xl">
          <BrandSignature width={70} />
          {/* فتحه من داخل حسبة المثبتة (مسح رمز مثلًا): ما فيه شريط متصفح يرجع منه */}
          {inApp && <a href="/" aria-label="رجوع" className="press absolute start-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10"><Icon name="back" size={18} /></a>}
        </div>
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="head-title truncate text-2xl">
              <Glyph e={EVENT_TYPE_ICONS[event.type]} size={18} /> {event.name}
            </h1>
            <p className="head-muted text-xs">
              {EVENT_TYPE_LABELS[event.type]}
              {event.startDate && ` · ${formatDate(event.startDate)}`}
              {event.endDate && ` ← ${formatDate(event.endDate)}`}
              {monthKey && ` · ${formatMonth(monthKey)}`} · {participants.filter((p) => !p.removedAt).length} مشارك
            </p>
          </div>
          <Badge tone={canEdit ? "saffron" : "neutral"}>{canEdit ? "يمكنك الإضافة والتعديل" : "للقراءة فقط"}</Badge>
        </div>
      </header>

      <VarianceBar running={bundle.income ? netTotals(bundle) : undefined} totals={totals} currency={cur} contingencyPercent={event.contingencyPercent} className="[--bar-w:48rem]" />

      <main className="pb-nav stagger mx-auto max-w-3xl space-y-4 px-4 pt-4">
        {/* اختر اسمك أو رقم جوالك */}
        <Card className={cx("p-4", !meValid && "border-saffron-500 ring-2 ring-saffron-100")}>
          {!meValid ? (
            <>
              <p className="font-bold">{source === "link" ? "اختر اسمك" : "اختر اسمك أو رقم جوالك"}</p>
              <p className="mb-3 text-xs text-ink-500">لترى حصتك والمبالغ المطلوبة منك أو المستحقة لك فقط.</p>
              {source !== "link" && <Segmented
                value={pickMode}
                onChange={setPickMode}
                options={[
                  { value: "name", label: "بالاسم" },
                  { value: "phone", label: "برقم الجوال" },
                ]}
                className="mb-3"
              />}
              {pickMode === "name" || source === "link" ? (
                <Select value="" onChange={(e) => choose(e.target.value || null)}>
                  <option value="">— اختر اسمك —</option>
                  {participants.filter((p) => !p.removedAt).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName}
                    </option>
                  ))}
                </Select>
              ) : (
                <div className="flex gap-2">
                  <TextInput value={phoneInput} onChange={(e) => setPhoneInput(e.target.value)} inputMode="tel" placeholder="05xxxxxxxx" className="text-left" dir="ltr" onKeyDown={(e) => e.key === "Enter" && pickByPhone()} />
                  <Button onClick={pickByPhone}>عرض حصتي</Button>
                </div>
              )}
            </>
          ) : (
            mine && (
              <div>
                <div className="flex items-center justify-between">
                  <p className="font-bold">
                    حصة {mine.participant.displayName}
                    {mine.participant.weight !== 1 && <span className="num ms-1 text-xs text-ink-500">({mine.participant.weight === 2 ? "حصتان" : `${mine.participant.weight} حصص`})</span>}
                  </p>
                  <button onClick={() => choose(null)} className="text-xs text-teal-700 hover:underline">
                    لست أنا
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  {bundle.income ? (
                    <div className="col-span-3"><MiniStat label={netTotals(bundle).build ? "نصيبك بعد كلفة البناء" : "نصيبك من الصافي"} value={formatMoney(-mine.actualShare, cur)} /></div>
                  ) : (
                    <>
                      <MiniStat label="نصيبك المخطط" value={formatMoney(mine.plannedShare, cur)} />
                      <MiniStat label="نصيبك الفعلي" value={formatMoney(mine.actualShare, cur)} />
                      <MiniStat label="دفعت" value={formatMoney(mine.paid, cur)} />
                    </>
                  )}
                </div>
                <div className="mt-3 space-y-1.5">
                  {mine.toPay.map((t) => (
                    <p key={t.toParticipantId} className="rounded-xl bg-over-50 px-3 py-2 text-sm text-over-600">
                      حوّل <b className="num">{formatMoney(t.amount, cur)}</b> إلى <b>{name(t.toParticipantId)}</b>
                    </p>
                  ))}
                  {mine.toReceive.map((t) => (
                    <p key={t.fromParticipantId} className="rounded-xl bg-save-50 px-3 py-2 text-sm text-save-600">
                      ستستلم <b className="num">{formatMoney(t.amount, cur)}</b> من <b>{name(t.fromParticipantId)}</b>
                    </p>
                  ))}
                  {mine.toPay.length === 0 && mine.toReceive.length === 0 && (
                    <p className="rounded-xl bg-sand-50 px-3 py-2 text-sm text-ink-700"><Icon name="check" size={15} className="text-save-600" /> لا يوجد عليك أو لك شيء حالياً.</p>
                  )}
                </div>
              </div>
            )
          )}
        </Card>

        <Button
          variant="secondary"
          className="w-full"
          onClick={async () => {
            const text = buildWhatsAppSummary(bundle, { shareUrl: window.location.href, participantId: meValid ?? undefined });
            notify((await copyText(text)) ? "تم نسخ الملخص — الصقه في واتساب" : "تعذّر النسخ");
          }}
        >
          <Icon name="clipboard" size={16} /> نسخ ملخص نصي للواتساب
        </Button>

        {view === "items" ? (
          <BudgetLedger
            bundle={bundle}
            readOnly={!canEdit}
            onUpdateItem={canEdit ? saveItem : undefined}
            onEditItem={canEdit ? (item) => setEditing({ draft: item, isNew: false }) : undefined}
            onAddItem={canEdit ? (k) => setEditing({ draft: { categoryKey: k, paidByParticipantId: meValid }, isNew: true }) : undefined}
            meParticipantId={meValid}
          />
        ) : (
          <SettlementView bundle={bundle} readOnly highlightParticipantId={meValid} />
        )}

        {source === "link" && <p className="text-center text-xs text-ink-500">نسخة ثابتة من وقت إرسال الرابط.</p>}
        <p className="pt-4 text-center text-xs text-ink-500">
          أُنشئ بواسطة <a href="/" className="font-semibold text-teal-700">حسبة</a> — ميزانية السفرات والمناسبات والقطة
        </p>
      </main>

      <NavBar
        items={[
          { key: "items", label: `البنود (${bundle.items.length})`, icon: "receipt", active: view === "items", onClick: () => setView("items") },
          { key: "qatta", label: "التسوية", icon: "swap", active: view === "qatta", onClick: () => setView("qatta") },
        ]}
        add={canEdit ? { label: "إضافة مصروف", onClick: () => setEditing({ draft: { paidByParticipantId: meValid }, isNew: true }) } : null}
      />

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.isNew ? "مصروف جديد" : "تعديل البند"}>
        {editing && (
          <ItemForm
            advancedSplits={false}
            key={editing.draft.id ?? "new"}
            event={event}
            participants={monthKey ? activeParticipants(loaded, monthKey) : participants}
            canAssignPhase={false}
            meParticipantId={meValid}
            monthKey={monthKey}
            categories={bundle.event.type !== "trip" ? bundle.categories : undefined}
            initial={editing.draft}
            onSave={(item) => {
              saveItem(item);
              setEditing(null);
            }}
            onDelete={
              editing.isNew || !editing.draft.id
                ? undefined
                : () => {
                    deleteItem(editing.draft.id!);
                    setEditing(null);
                  }
            }
          />
        )}
      </Sheet>
      {toast}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-sand-50 px-1 py-2">
      <p className="text-2xs text-ink-500">{label}</p>
      <p className="num whitespace-nowrap text-sm font-bold">{value}</p>
    </div>
  );
}
