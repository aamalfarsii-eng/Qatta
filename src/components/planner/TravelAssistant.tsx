"use client";
import { canSpend, tellSpent } from "@/lib/points";
import { PointsCost } from "../points/Points";
import { ask, tell } from "@/lib/dialog";

import {PlanEditor} from "./PlanEditor";
import { useEffect, useState } from "react";
import type { Booking, CategoryKey, EventBundle, ExpenseItem } from "@/types/budget";
import { CATEGORY_ICONS, CATEGORY_KEYS, CATEGORY_LABELS } from "@/types/budget";
import { computeTotals, plannerBudget, fitsPlannerRoom } from "@/lib/accounting";
import { formatMoney } from "@/lib/format";
import { getSupabase } from "@/lib/supabase";
import {
  allItems,
  linkAdded,
  dayTotal,
  mapsLink,
  planItemsToExpenses,
  planTotal,
  splitByCategory,
  stayLink,
  PRICE_KIND_LABELS,
  type PlanItem,
  type TravelPlan,
} from "@/lib/travelPlan";
import { AmountInput, Button, Card, Field, SectionTitle, TextInput, cx } from "../ui";
import { Glyph, Icon, IconChip } from "../Icon";
import { langHeaders, t } from "@/lib/i18n";
import { awaitsBooking, itemPrice, kindForItem } from "@/lib/bookings";
import { canCancelSuggested } from "@/lib/suggested";

type Status = { enabled: boolean; map: boolean } | null;

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** مساعد سفر حقيقي: يبحث أسعار وأماكن حالية ويبني خطة يوم بيوم */
export function TravelAssistant({ owner,bundle, onAdd, onCancel, onBook }: { owner:string;bundle: EventBundle; onBook: (item: ExpenseItem) => void; onAdd: (items: ExpenseItem[]) => void; onCancel: (ids: string[]) => void }) {
  const { event, items, participants } = bundle;
  const cur = event.baseCurrency;
  const totals = computeTotals(bundle);
  const suggested = plannerBudget(bundle);

  const [status, setStatus] = useState<Status>(null);
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState(event.startDate ?? "");
  const [endDate, setEndDate] = useState(event.endDate ?? "");
  const [travelers, setTravelers] = useState<number | null>(Math.max(1, participants.length || Math.round(totals.totalWeight) || 1));
  const [budget, setBudget] = useState<number | null>(suggested);
  const [notes, setNotes] = useState("");
  const [skip] = useState<CategoryKey[]>(() =>
    CATEGORY_KEYS.filter((k) => items.some((i) => i.categoryKey === k && i.status !== "planned")),
  );

  // بعد ظهور الخطة تنطوي خانات الطلب في سطر واحد فتكون الخطة أول ما يُرى
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searches, setSearches] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<TravelPlan | null>(null);
  const [marked, setMarked] = useState<Set<string>>(new Set());
  // بند الخطة ← بند الميزانية الذي نشأ عنه. إذا أُلغي من الميزانية رجع البند متاحًا للإضافة
  const [links, setLinks] = useState<Record<string, string>>({});
  const added = new Set([...marked].filter((id) => !links[id] || items.some((i) => i.id === links[id])));

  useEffect(() => {
    fetch("/api/travel-assistant")
      .then((r) => r.json())
      .then((d: { enabled?: boolean; map?: boolean }) => setStatus({ enabled: !!d.enabled, map: !!d.map }))
      .catch(() => setStatus(null));
  }, []);

  type RecordPlan={id:string;revision:string;payload:{plan:TravelPlan;destination:string;startDate:string;endDate:string;travelers:number|null;budget:number|null;notes:string;added:string[];links?:Record<string,string>;deleted?:boolean;updated:number}};
  const [saved,store]=useState<RecordPlan[]>([]),[active,choose]=useState<RecordPlan|null>(null);
  const [editing,edit]=useState(false),[saving,lock]=useState(false),[message,say]=useState("");
  const db=getSupabase(),local="hasba-trips:"+owner+":"+event.id;
  useEffect(()=>{
    let off=false;
    (async()=>{
      if(!db){store(JSON.parse(localStorage.getItem(local)||"[]"));return}
      const {data,error}=await db.from("trip_notebooks").select("id,revision,payload").eq("owner",owner).eq("trip",event.id);
      if(error)throw error;
      if(!off)store((data as RecordPlan[]).filter(r=>!r.payload.deleted).sort((a,b)=>b.payload.updated-a.payload.updated));
    })().catch(()=>say("تعذّر تحميل الخطط. أعد فتح المساعد عند عودة الاتصال."));
    return ()=>{off=true}
  },[owner,event.id,db,local]);
  async function keep(p:TravelPlan,copy=false,done=added,linked=links){
    if(allItems(p).some(x=>!x.title.trim()||x.amount<0||!Number.isFinite(x.amount)))return say("راجع أسماء البنود ومبالغها.");
    lock(true);say("");
    const old=copy?null:active;
    const row:RecordPlan={id:old?.id||crypto.randomUUID(),revision:crypto.randomUUID(),payload:{plan:p,destination,startDate,endDate,travelers,budget,notes,added:[...done],links:linked,updated:Date.now()}};
    const next=[row,...saved.filter(r=>r.id!==row.id)];
    try{
      if(db){
        const q=db.from("trip_notebooks");
        const op=old?q.update({payload:row.payload,revision:row.revision}).eq("owner",owner).eq("trip",event.id).eq("id",old.id).eq("revision",old.revision):q.insert({...row,owner,trip:event.id});
        const result=await op.select("id").single();
        if(result.error)throw result.error;
      }else localStorage.setItem(local,JSON.stringify(next));
      choose(row);store(next);setPlan(p);edit(false);say(db?"حُفظت الخطة في حسابك":"حُفظت الخطة على هذا الجهاز");
    }catch{say("لم تُحفظ الخطة. تحقق من الاتصال أو احفظ نسخة جديدة إذا تغيّرت على جهاز آخر.")}
    finally{lock(false)}
  }
  function openPlan(r:RecordPlan){
    const x=r.payload;
    
    choose(r);setDestination(x.destination);setStartDate(x.startDate);setEndDate(x.endDate);setTravelers(x.travelers);setBudget(x.budget);setNotes(x.notes);setPlan(x.plan);setAsking(false);setMarked(new Set(x.added));setLinks(x.links??{});edit(false);say("");setError(null);
    requestAnimationFrame(()=>document.getElementById("approved-trip")?.scrollIntoView({block:"start"}));
  }
  async function removePlan(r:RecordPlan){
    if(!(await ask("حذف هذه الخطة المحفوظة؟ البنود التي أضفتها منها للميزانية تبقى كما هي.",{ok:"حذف الخطة",cancel:"رجوع",danger:true})))return;
    lock(true);say("");
    try{
      const next=saved.filter(x=>x.id!==r.id);
      if(db){
        // الجدول لا يسمح بحذف الصف: نفرّغ محتواه ونعلّمه محذوفًا فلا يظهر ثانية
        const payload={...r.payload,plan:{...r.payload.plan,summary:"",fixed:[],days:[],tips:[],mapImage:null},destination:"",notes:"",added:[],links:{},deleted:true,updated:Date.now()};
        const {error}=await db.from("trip_notebooks").update({payload,revision:crypto.randomUUID()}).eq("owner",owner).eq("trip",event.id).eq("id",r.id).eq("revision",r.revision).select("id").single();
        if(error)throw error;
      }else localStorage.setItem(local,JSON.stringify(next));
      store(next);
      if(active?.id===r.id){choose(null);setPlan(null)}
      say("حُذفت الخطة المحفوظة");
    }catch{say("لم تُحذف الخطة. تحقق من الاتصال وأعد المحاولة.")}
    finally{lock(false)}
  }
  const budgetItem=(id:string)=>items.find(i=>i.id===links[id]);
  /** معرّف بند الميزانية إن كان إلغاؤه ممكنًا */
  const undoId=(id:string)=>{const it=items.find(i=>i.id===links[id]);return it&&canCancelSuggested(bundle,it)?it.id:null};
  const run = async () => {
    if(editing||saving||busy||!(await canSpend("travel",true)))return;
    choose(null);say("");
    let finished = false;
    setBusy(true);
    setAsking(false);
    setError(null);
    setPlan(null);
    setSearches([]);
    setNote(null);
    setMarked(new Set());
    setLinks({});
    try {
      const token = (await getSupabase()?.auth.getSession())?.data.session?.access_token;
      const res = await fetch("/api/travel-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...langHeaders(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          destination: destination.trim(),
          startDate: startDate || null,
          endDate: endDate || null,
          travelers: Math.max(1, Math.round(travelers ?? 1)),
          budget: budget && budget > 0 ? budget : null,
          currency: cur,
          notes: notes.trim(),
          skip,
        }),
      });
      if (!res.ok || !res.body) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || "تعذّر تشغيل المساعد");
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let got = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (value) buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as
            | { type: "search"; query: string }
            | { type: "status"; text: string }
            | { type: "plan"; plan: TravelPlan }
            | { type: "error"; error: string };
          if (ev.type === "search") setSearches((s) => [...s, ev.query]);
          else if (ev.type === "status") setNote(ev.text);
          else if (ev.type === "plan") {
            setPlan(ev.plan);
            got = true;
            finished = true;
          } else if (ev.type === "error") throw new Error(ev.error);
        }
        if (done) break;
      }
      if (!got) throw new Error("انقطع الاتصال قبل ما تكتمل الخطة، جرّب مرة ثانية");
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر تشغيل المساعد");
    } finally {
      setBusy(false);
      setNote(null);
      void tellSpent(finished ? t("هذي الخطة أسعارها تقدير بلا بحث، فما انخصمت نقاط.") : undefined);
    }
  };

  const add = (ids: string[]) => {
    if (!plan||saving||editing) return;
    if(plan.currency!==cur){void tell("عملة الخطة مختلفة عن عملة الرحلة. لا يمكن إضافة المبالغ دون تحويلها.");return;}
    const fresh = ids.filter((id) => !added.has(id));
    const rows = planItemsToExpenses(event, plan, fresh);
    if (!rows.length) return;
    if (!fitsPlannerRoom(bundle, rows)) { void tell("المبلغ يتجاوز المتاح دون الاحتياطي. عدّل الخطة أو الميزانية أولًا."); return; }
    onAdd(rows);
    const done=new Set([...added,...fresh]),linked={...links,...linkAdded(plan,fresh,rows)};
    setMarked(done);setLinks(linked);
    // من أضاف الخطة لميزانيته اعتمدها: تُحفظ معها حتى لا تضيع عند الخروج من الصفحة
    void keep(plan,false,done,linked);
  };

  const total = plan ? planTotal(plan) : 0;
  const displayCurrency=plan?.currency||cur;
  const over = plan && budget ? total > budget : false;
  const remainingIds = plan ? allItems(plan).filter((i) => i.amount > 0 && !added.has(i.id)).map((i) => i.id) : [];

  // قبل فتح خطة تكون المحفوظة في الأعلى، وبعد فتحها تنزل تحتها
  const savedPlans = saved.length > 0 && (
    <Card className="p-4">
      <SectionTitle>خططي المعتمدة · {saved.length}</SectionTitle>
      {saved.map((r) => (
        <button key={r.id} className="my-2 flex w-full justify-between gap-3 rounded-xl bg-teal-50 p-3 text-start text-teal-900" disabled={saving || busy || editing} onClick={() => openPlan(r)}>
          <span>{r.payload.destination || event.name} · {r.payload.plan.days.length} أيام<small className="block">{r.payload.startDate} · {r.payload.plan.summary.slice(0, 42)}</small></span>
          <b className="shrink-0">{formatMoney(planTotal(r.payload.plan), r.payload.plan.currency)} ›</b>
        </button>
      ))}
    </Card>
  );

  return (
    <div className="space-y-4">
      {!plan && savedPlans}
      {status?.enabled===false&&<p>إنشاء خطة جديدة غير متاح حاليًا.</p>}
      {plan && !asking && (
        <Card className="flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="truncate font-bold text-ink-900" translate="no">{destination || event.name}</p>
            <p className="text-xs text-ink-500">{`عدد الأيام ${plan.days.length} · عدد المسافرين ${travelers ?? 1}`}</p>
          </div>
          <Button variant="secondary" disabled={saving || editing} onClick={() => setAsking(true)}>خطة جديدة</Button>
        </Card>
      )}
      <fieldset hidden={!!plan && !asking} disabled={saving||editing||status?.enabled===false}>
      <Card className="p-4">
        <SectionTitle hint="يبحث أسعار وأماكن حالية من الويب، ويبني خطة يوم بيوم مع مصدر كل سعر">مساعد السفر الذكي</SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الوجهة" className="col-span-2">
            <TextInput value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="مثلاً: إسطنبول، أو جورجيا من الرياض" />
          </Field>
          <Field label="من تاريخ">
            <TextInput type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <Field label="إلى تاريخ">
            <TextInput type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
          <Field label="عدد المسافرين">
            <AmountInput value={travelers} onCommit={(v) => setTravelers(v == null ? null : Math.max(1, Math.round(v)))} nullable placeholder="1" />
          </Field>
          <Field label={`الميزانية (${cur})`} hint={event.budgetMode === "top_down" ? `المتاح دون الاحتياطي ${formatMoney(suggested ?? 0, cur)}` : "اتركها فاضية لخطة متوسطة"}>
            <AmountInput value={budget} onCommit={setBudget} nullable placeholder="0" />
          </Field>
          <Field label="وش تحبون؟" className="col-span-2" hint="اختياري: طبيعة، تسوق، أطفال، مطاعم حلال، فندق قريب من المترو...">
            <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={600} />
          </Field>
        </div>
        {skip.length > 0 && (
          <p className="mt-2 text-xs text-ink-500">
            ما راح يقترح {skip.map((k) => CATEGORY_LABELS[k]).join("، ")} لأن عندكم بنود محجوزة فيها.
          </p>
        )}
        <Button className="mt-4 w-full" disabled={busy || destination.trim().length < 2} onClick={run}>
          <Icon name="spark" size={18} /> {busy ? "يبحث ويخطط..." : "خطط لي"} <PointsCost kind="travel" />
        </Button>
        {busy && (
          <ul className="mt-3 space-y-1 text-xs text-ink-500">
            {searches.map((s, i) => (
              <li key={i} className="rise flex items-center gap-1.5" style={{ ["--d" as string]: "0ms" }}>
                <Icon name="compass" size={14} className="spin-in" /> يبحث: {s}
              </li>
            ))}
            <li>{note ?? (searches.length ? "يجمع الأسعار..." : "يبدأ البحث، الخطة تاخذ دقيقة أو دقيقتين")}</li>
          </ul>
        )}
        {error && <p className="mt-3 rounded-xl bg-over-50 p-3 text-sm text-over-600">{error}</p>}
      </Card>

      </fieldset>
      <div id="approved-trip" className="scroll-mt-20">
      {plan&&editing&&<Card className="p-4"><PlanEditor busy={saving} plan={plan} cancel={()=>{edit(false);say("")}} save={p=>void keep(p)}/></Card>}
      <p role="status" className="text-sm text-save-600">{saving?"جارٍ الحفظ…":message}</p></div>
      {plan && !editing && (
        <>
          <Card className="p-4">
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-display text-lg font-bold text-teal-900">الخطة</p>
              <p className={cx("num text-lg font-bold", over ? "text-over-600" : budget ? "text-save-600" : "text-ink-900")}>
                {formatMoney(total, displayCurrency)}
              </p>
            </div>
            {plan.summary && <p className="mt-1 text-sm text-ink-700">{plan.summary}</p>}
            <p className="mt-1 text-xs text-ink-500">الأسعار قُرئت يوم {plan.checkedOn}، وممكن تتغير وقت الحجز.</p>

            {plan.mapImage && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={plan.mapImage} alt="خريطة أماكن الخطة" className="mt-3 w-full rounded-xl" />
            )}

            <p className="mb-1.5 mt-4 text-xs font-semibold text-ink-700">توزيع الميزانية من الأسعار</p>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-sand-100">
              {splitByCategory(plan).map((s, i) => (
                <div key={s.categoryKey} style={{ width: `${s.share}%`, opacity: 1 - i * 0.15 }} className="bg-teal-700" />
              ))}
            </div>
            <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
              {splitByCategory(plan).map((s) => (
                <li key={s.categoryKey} className="flex justify-between gap-2">
                  <span className="text-ink-700">
                    <Glyph e={CATEGORY_ICONS[s.categoryKey]} size={14} /> {CATEGORY_LABELS[s.categoryKey]}
                  </span>
                  <span className="num">
                    {formatMoney(s.amount, displayCurrency)} <span className="text-ink-500">{s.share}%</span>
                  </span>
                </li>
              ))}
            </ul>
            {remainingIds.length > 0 ? (
              <>
                <Button size="lg" className="mt-4 w-full" disabled={saving} onClick={() => add(remainingIds)}>اعتمد الخطة وأضفها للميزانية</Button>
                <p className="mt-2 text-center text-xs text-ink-500">تُحفظ في خططك، وتدخل بنودها ميزانية الرحلة. تقدر تلغي أي بند بعدها.</p>
              </>
            ) : (
              <p className="mt-4 rounded-xl bg-save-50 p-3 text-center text-sm font-semibold text-save-600">الخطة معتمدة، وبنودها في ميزانيتك</p>
            )}
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Button variant="secondary" disabled={saving} onClick={() => { say(""); edit(true); }}>تعديل الخطة</Button>
              <Button variant="secondary" disabled={saving} onClick={() => void keep(plan, !!active)}>{active ? "حفظ نسخة جديدة" : "حفظ دون إضافة"}</Button>
              {active && <Button variant="danger" disabled={saving} onClick={() => void removePlan(active)}>حذف الخطة</Button>}
            </div>
          </Card>

          {plan.fixed.length > 0 && (
            <Card className="p-4">
              <p className="mb-2 font-display font-bold text-teal-900">حجوزات الرحلة</p>
              <ItemList items={plan.fixed} cur={displayCurrency} destination={destination} added={added} onAdd={(id) => add([id])} undoId={undoId} onUndo={(id) => onCancel([id])} budgetItem={budgetItem} onBook={onBook} bookings={event.bookings ?? []} stay={{ startDate, endDate, travelers: travelers ?? 1 }} />
            </Card>
          )}

          {plan.days.map((d) => (
            <Card key={d.day} className="p-4">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <p className="font-display font-bold text-teal-900">
                  اليوم {d.day} <span className="font-sans text-sm font-normal text-ink-500">· {d.title}</span>
                </p>
                <span className="num text-sm text-ink-700">{formatMoney(dayTotal(d), displayCurrency)}</span>
              </div>
              <ItemList items={d.items} cur={displayCurrency} destination={destination} added={added} onAdd={(id) => add([id])} undoId={undoId} onUndo={(id) => onCancel([id])} budgetItem={budgetItem} onBook={onBook} bookings={event.bookings ?? []} stay={{ startDate, endDate, travelers: travelers ?? 1 }} />
            </Card>
          ))}

          {plan.tips.length > 0 && (
            <Card className="p-4">
              <p className="mb-2 flex items-center gap-2 font-display font-bold text-teal-900">
                <IconChip name="bulb" className="sm" /> نصائح
              </p>
              <ul className="list-inside list-disc space-y-1 text-sm text-ink-700">
                {plan.tips.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
      {plan && savedPlans}
    </div>
  );
}

function ItemList({
  items,
  cur,
  destination,
  added,
  onAdd,
  undoId,
  onUndo,
  budgetItem,
  onBook,
  stay,
  bookings,
}: {
  items: PlanItem[];
  cur: string;
  destination: string;
  added: Set<string>;
  onAdd: (id: string) => void;
  undoId: (id: string) => string | null;
  onUndo: (itemId: string) => void;
  budgetItem: (id: string) => ExpenseItem | undefined;
  onBook: (item: ExpenseItem) => void;
  bookings: Booking[];
  stay: { startDate: string; endDate: string; travelers: number };
}) {
  return (
    <ul className="divide-y divide-sand-100">
      {items.map((it) => {
        const done = added.has(it.id);
        const undo = done ? undoId(it.id) : null;
        const mine = done ? budgetItem(it.id) : undefined;
        const offer = it.priceKind === "live" && it.sourceUrl && /^https?:\/\//i.test(it.sourceUrl) ? it.sourceUrl : null;
        const live = offer ?? (it.categoryKey === "lodging" ? stayLink(it, destination, stay, cur) : null);
        return (
          <li key={it.id} className="flex items-start gap-3 py-2.5">
            <Glyph e={CATEGORY_ICONS[it.categoryKey]} size={18} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink-900">{it.title}</p>
              <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-500">
                {it.place && (
                  <a href={mapsLink(it.place, destination)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-teal-800">
                    <Icon name="pin" size={13} /> {it.place.name}
                  </a>
                )}
                {!offer && it.sourceUrl && /^https?:\/\//i.test(it.sourceUrl) ? (
                  <a href={it.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 hover:text-teal-800">
                    <Icon name="link" size={13} /> {it.sourceName || hostOf(it.sourceUrl)}
                  </a>
                ) : it.sourceName ? (
                  <span>{it.sourceName}</span>
                ) : null}
                {it.priceKind && <span className="font-semibold text-ink-700">{PRICE_KIND_LABELS[it.priceKind]}</span>}
                {it.note && <span>{it.note}</span>}
              </div>
              {live && (
                <a href={live} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-teal-800 underline underline-offset-4">
                  <Icon name="link" size={13} /> {offer ? "افتح الحجز بهذا السعر" : "شوف سعره الآن لنفس التواريخ"}
                </a>
              )}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className={cx("num text-sm", done ? "text-ink-500" : "text-ink-900")}>{mine && mine.status !== "planned" ? formatMoney(itemPrice(mine), mine.currency) : formatMoney(it.amount, cur)}</span>
              {it.amount > 0 &&
                (done ? (
                  <span className="stamp inline-flex items-center gap-1 text-xs text-ink-500">
                    <Icon name="tick" size={13} /> {mine?.status === "paid" ? "مدفوع" : mine?.status === "booked" ? "محجوز" : "أُضيف"}
                    {undo && <button type="button" className="min-h-11 px-1 font-semibold text-over-600 underline underline-offset-4" onClick={() => onUndo(undo)}>إلغاء الإضافة</button>}
                  </span>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => onAdd(it.id)}>
                    أضف للميزانية
                  </Button>
                ))}
              {mine && kindForItem(mine) && awaitsBooking(mine, bookings) && <Button size="sm" variant="secondary" onClick={() => onBook(mine)}>حجزته</Button>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

