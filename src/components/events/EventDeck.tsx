"use client";

import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { EventBundle, EventSummary } from "@/types/budget";
import { computeBalances, computeCategoryBreakdown, computeTransfers, invalidSettlementItems } from "@/lib/accounting";
import { formatAmount, formatMoney } from "@/lib/format";
import { SeaCard, StageNav, useSwipe } from "../FocusCard";
import { Icon } from "../Icon";
import { Avatar, DeleteIcon, cx } from "../ui";

export interface DeckFace {
  title: ReactNode;
  /** النوع والموعد */
  badge: ReactNode;
  label: ReactNode;
  value: ReactNode;
  over: boolean;
  pct: number;
  lines: { label: string; value: ReactNode }[];
  /** ما يحتاج انتباهك في هذا الحدث */
  flags?: ReactNode;
}

/** ألوان شرائح الفئات بترتيبها من الأكبر */
const TONES = ["#38bdf8", "#e5a95c", "#34d399", "#ff7e5f", "#a78bfa", "#f472b6", "#facc15", "#94a3b8"];

/** تفاصيل الحدث الظاهر (فئاته وقطته)، بنسخة لكل تحديث حتى لا نعيد طلبها مع كل قلبة */
const kept = new Map<string, EventBundle>();
const KEEP = 12;

export function useDetails(e: EventSummary, load?: (id: string) => Promise<EventBundle | null>) {
  const key = `${e.id}:${e.updatedAt}:${e.actualTotal}:${e.plannedTotal}`;
  const [, redraw] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    if (kept.has(key) || !latest.current) return;
    let live = true;
    // من يقلّب البطاقات بسرعة لا يحمّل كل واحدة مرّ عليها
    const t = window.setTimeout(() => {
      latest.current!(e.id)
        .then((b) => {
          if (!live) return;
          if (!b) return setFailed(key);
          kept.set(key, b);
          if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
          setFailed(null);
          redraw((n) => n + 1);
        })
        .catch(() => live && setFailed(key));
    }, 450);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [key, e.id]);
  return { bundle: kept.get(key) ?? null, failed: failed === key };
}

/**
 * كومة الأحداث: الماء في الأعلى للحدث المختار، وتحته بطاقته وخلفها ما يليها. السحب والأسهم للتنقل، والضغط يفتح الحدث،
 * و«اقلب للقطة» يقلبها على نصيب كل واحد وأقل عدد من التحويلات. الأرقام من نفس حسابات صفحة الحدث.
 */
export function EventDeck({ pool, at, face, tone, sea, onOpen, onStep, onAdd, onMore, onDelete, load }: {
  pool: EventSummary[];
  at: number;
  face: DeckFace;
  /** لون النوع، يصبغ البطاقة بخفة */
  tone: string;
  /** مكان بطاقة الماء في رأس الصفحة. المصروف المشترك بلا بطاقة ماء */
  sea?: HTMLElement | null;
  onOpen: () => void;
  onStep?: (by: number) => void;
  onAdd?: () => void;
  onMore?: () => void;
  onDelete?: () => void;
  load?: (id: string) => Promise<EventBundle | null>;
}) {
  const e = pool[at];
  const { bundle, failed } = useDetails(e, load);
  const [flipped, setFlipped] = useState<string | null>(null);
  const back = flipped === e.id;
  const [chip, setChip] = useState<string | null>(null);
  useEffect(() => setChip(null), [e.id]);

  // البطاقة التي غادرت تكمل خروجها جهة السحب ثم تختفي
  const [gone, setGone] = useState<{ e: EventSummary; by: number } | null>(null);
  const front = useRef<HTMLDivElement>(null);
  const go = onStep && ((by: number) => {
    setFlipped(null);
    setGone({ e, by });
    onStep(by);
  });
  useEffect(() => {
    if (!gone) return;
    const t = window.setTimeout(() => setGone(null), 420);
    return () => window.clearTimeout(t);
  }, [gone]);
  const swipe = useSwipe({
    onPrev: go && (() => go(-1)),
    onNext: go && (() => go(1)),
    onDrag: go && ((dx) => front.current?.style.setProperty("--drag", String(dx))),
  });

  // الشرائح بقدر المصروف في كل فئة، وقبل أول مصروف بقدر المخطط
  const cats = useMemo(() => {
    if (!bundle) return [];
    const all = computeCategoryBreakdown(bundle);
    const spent = all.filter((c) => c.actual > 0);
    return (spent.length ? spent.map((c) => ({ ...c, size: c.actual })) : all.filter((c) => c.planned > 0).map((c) => ({ ...c, size: c.planned }))).sort((a, b) => b.size - a.size);
  }, [bundle]);
  const sum = cats.reduce((n, c) => n + c.size, 0);
  const picked = cats.find((c) => c.key === chip);
  const pickedOver = !!picked && picked.planned > 0 && picked.actual > picked.planned;
  const cur = e.baseCurrency;
  // خلف الأمامية بطاقتان، وكومة من اثنين خلفها واحدة
  const behind = Array.from({ length: Math.min(2, pool.length - 1) }, (_, i) => pool[(at + i + 1) % pool.length]);
  // المصروف المشترك لكل شهر تسويته، فلا نقلب بطاقته على رقم واحد
  const canFlip = !!load && e.type !== "monthly";
  const drops = bundle?.items.length;

  return (
    <section className="stage relative flex flex-col" style={{ "--tint": face.over ? "#f87171" : tone } as CSSProperties} {...swipe}>
      {sea && createPortal(<SeaCard of={e.id} drops={drops} over={face.over} pct={face.pct} label={face.label} value={face.value} lines={face.lines} badge={<><span translate="no">{e.name}</span> · {face.badge}</>} />, sea)}
      <div className="deck">
        {[...behind].reverse().map((x, i) => (
          <div key={x.id} aria-hidden className="deck-card" style={{ "--at": behind.length - i } as CSSProperties}>
            <div className="deck-face" />
          </div>
        ))}
        <div key={e.id} ref={front} className="deck-card is-front" style={{ "--at": 0 } as CSSProperties}>
          <div className={cx("deck-turn", back && "is-back")}>
            <article className="deck-face p-4" inert={back}>
              <div className="relative flex items-center justify-between gap-2 text-xs">
                <span className="deck-badge">{face.badge}</span>
                <span role="img" aria-label={`عدد المشاركين ${e.participantCount}`} className="inline-flex shrink-0 items-center gap-1 text-white/75"><Icon name="users" size={15} /><span className="num">{e.participantCount}</span></span>
              </div>
              <button type="button" onClick={onOpen} className="deck-open relative mt-1.5 block w-full truncate text-start font-display text-xl font-bold leading-snug">
                <span className="sr-only">فتح</span> {face.title}
              </button>
              {sea === undefined && <p className="relative mt-1 text-xs text-white/75">{face.label}</p>}
              <p className={cx("relative truncate text-[1.75rem] font-bold leading-tight", sea !== undefined && "mt-1", face.over && "stage-warn")}><span className="num">{face.value}</span></p>
              <p className="relative truncate text-xs text-white/70">{face.lines.map((x) => <span key={x.label} className="me-3"><span>{x.label}</span> <span className="num">{x.value}</span></span>)}</p>
              {face.flags && <div className="no-scrollbar relative z-10 mt-1.5 flex gap-1.5 overflow-x-auto">{face.flags}</div>}

              <div className="relative z-10 mt-auto pt-2" onTouchStart={(x) => x.stopPropagation()}>
                {cats.length > 0 && (
                  <div role="group" aria-label="فئات المصروف" className="deck-cats" data-plan={e.actualTotal > 0 ? undefined : ""}>
                    {cats.map((c, i) => (
                      <button key={c.key} type="button" aria-label={c.name} aria-pressed={chip === c.key} onClick={() => setChip(chip === c.key ? null : c.key)} style={{ "--cat": TONES[i % TONES.length], flexGrow: Math.max(0.04, c.size / sum) } as CSSProperties} />
                    ))}
                  </div>
                )}
                <p aria-live="polite" className={cx("num h-5 truncate text-xs text-white/75", pickedOver && "stage-warn")}>
                  {picked ? (
                    <><b translate="no">{picked.name}</b>: {formatMoney(picked.size, cur)}{sum > 0 && ` (${Math.round((picked.size / sum) * 100)}٪)`}{picked.actual > 0 && picked.planned > 0 && <> · <span>المخطط</span> {formatAmount(picked.planned, cur)}</>}</>
                  ) : cats.length > 0 ? "اضغط على شريحة الفئة لعرض التفاصيل" : null}
                </p>
              </div>
              <div className="deck-foot">
                {canFlip ? <button type="button" onClick={() => setFlipped(e.id)} className="deck-flip press"><Icon name="swap" size={15} /> اقلب للقطة</button> : <button type="button" onClick={onOpen} className="deck-flip press">فتح</button>}
                <span className="ms-auto flex items-center">
                  {onMore && <button type="button" aria-label={`خيارات ${e.name}`} onClick={onMore} className="press grid h-11 w-10 place-items-center rounded-full text-white/75"><Icon name="more" size={20} /></button>}
                  {onDelete && <DeleteIcon name={e.name} onClick={onDelete} className="!text-white/75" />}
                  {onAdd && <button type="button" onClick={onAdd} className="deck-flip is-add press ms-1">+ مصروف</button>}
                </span>
              </div>
            </article>

            {canFlip && (
              <article className="deck-face deck-back p-4" inert={!back}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate text-sm font-bold text-[#86e3b9]">القطة · أقل عدد تحويلات</h3>
                  <span className="min-w-0 truncate text-xs text-white/70">{face.title}</span>
                </div>
                {back && (bundle ? <Split bundle={bundle} /> : <p className="px-4 pt-8 text-center text-sm text-white/75">{failed ? "تعذّر تحميل القطة. تحقق من الاتصال." : "لحظة…"}</p>)}
                <div className="deck-foot mt-auto">
                  <button type="button" onClick={() => setFlipped(null)} className="deck-flip press"><Icon name="undo" size={15} /> رجوع</button>
                  <button type="button" onClick={onOpen} className="deck-flip is-add press ms-auto">التسوية داخل الحدث</button>
                </div>
              </article>
            )}
          </div>
        </div>
        {gone && gone.e.id !== e.id && (
          <div key={gone.e.id + "-gone"} aria-hidden className="deck-card is-gone" data-by={gone.by}>
            <div className="deck-face"><p className="truncate px-4 pt-5 text-center font-display text-xl font-bold" translate="no">{gone.e.name}</p></div>
          </div>
        )}
      </div>
      {go && <StageNav onPrev={() => go(-1)} onNext={() => go(1)} prevLabel="السابق" nextLabel="التالي" place={{ at, of: pool.length }} />}
    </section>
  );
}

const ROWS = 3;

/** ظهر البطاقة: نصيب كل واحد، ثم أقل عدد من التحويلات */
function Split({ bundle }: { bundle: EventBundle }) {
  const cur = bundle.event.baseCurrency;
  const broken = invalidSettlementItems(bundle).length > 0;
  const people = broken ? [] : computeBalances(bundle).filter((b) => b.owed > 0 || b.paid > 0);
  const moves = broken ? [] : computeTransfers(bundle);
  const name = (id: string) => bundle.participants.find((p) => p.id === id)?.displayName ?? "—";
  if (broken) return <p className="py-6 text-center text-sm text-white/80">راجع بيانات البنود قبل حساب القطة.</p>;
  if (!people.length) return <p className="py-6 text-center text-sm text-white/80">لا مصاريف مشتركة بعد، فلا أحد عليه شيء.</p>;
  return (
    <div className="min-h-0 flex-1 pt-2">
      <ul aria-label="نصيب كل واحد" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" onTouchStart={(x) => x.stopPropagation()}>
        {people.map((b) => (
          <li key={b.participantId} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] py-1 pe-3 ps-1">
            <Avatar name={b.displayName} size={26} />
            <span className="leading-tight">
              <span className="block max-w-24 truncate text-2xs text-white/75" translate="no">{b.displayName}</span>
              <b className="num block text-xs">{formatAmount(b.owed, cur)}</b>
            </span>
          </li>
        ))}
      </ul>
      {moves.length ? (
        <ul aria-label="أقل التحويلات" className="mt-2 space-y-1.5">
          {moves.slice(0, moves.length > ROWS ? ROWS - 1 : ROWS).map((m, i) => (
            <li key={i} className="deck-pay">
              <span className="min-w-0 truncate" translate="no">{name(m.fromParticipantId)}</span>
              <span aria-label="يحوّل إلى" role="img" className="deck-move shrink-0" />
              <span className="min-w-0 flex-1 truncate" translate="no">{name(m.toParticipantId)}</span>
              <b className="num shrink-0">{formatMoney(m.amount, cur)}</b>
            </li>
          ))}
          {moves.length > ROWS && <li className="text-center text-xs text-white/75">{`وباقي التحويلات ${moves.length - ROWS + 1}`}</li>}
        </ul>
      ) : (
        <p className="mt-4 text-center text-sm font-semibold text-[#86e3b9]">الحساب متسوّي، ولا تحويل باقٍ.</p>
      )}
    </div>
  );
}
