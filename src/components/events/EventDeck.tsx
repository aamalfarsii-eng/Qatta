"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { EventBundle, EventSummary } from "@/types/budget";
import { EVENT_TYPE_ICONS } from "@/types/budget";
import { computeBalances, computeCategoryBreakdown, computeTransfers, invalidSettlementItems } from "@/lib/accounting";
import { formatAmount, formatMoney } from "@/lib/format";
import { waterLevel } from "@/lib/water";
import { StageNav, useSwipe } from "../FocusCard";
import { Icon, IconChip } from "../Icon";
import { Avatar, cx } from "../ui";
import { Tank } from "../visual/Tank";

export interface DeckFace {
  title: ReactNode;
  sub?: ReactNode;
  label: ReactNode;
  value: ReactNode;
  over: boolean;
  pct: number;
  tiles: { label: string; value: ReactNode }[];
}

/** تفاصيل الحدث الظاهر (فئاته وقطته)، بنسخة لكل تحديث حتى لا نعيد طلبها مع كل قلبة */
const kept = new Map<string, EventBundle>();
const KEEP = 12;

function useDetails(e: EventSummary, load?: (id: string) => Promise<EventBundle | null>) {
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
 * كومة الأحداث: البطاقة الأمامية هي الحدث المختار وخلفها ما يليه. السحب والأسهم للتنقل، والضغط يفتح الحدث،
 * وزر «القطة» يقلبها على نصيب كل واحد وأقل عدد من التحويلات. الأرقام من نفس حسابات صفحة الحدث.
 */
export function EventDeck({ pool, at, face, onOpen, onStep, load }: {
  pool: EventSummary[];
  at: number;
  face: DeckFace;
  onOpen: () => void;
  onStep?: (by: number) => void;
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

  const cats = useMemo(
    () => (bundle ? computeCategoryBreakdown(bundle).filter((c) => c.actual > 0 || c.planned > 0).sort((a, b) => b.actual - a.actual || b.planned - a.planned) : []),
    [bundle],
  );
  const picked = cats.find((c) => c.key === chip);
  const cur = e.baseCurrency;
  // خلف الأمامية بطاقتان، وكومة من اثنين خلفها واحدة
  const behind = Array.from({ length: Math.min(2, pool.length - 1) }, (_, i) => pool[(at + i + 1) % pool.length]);
  // المصروف المشترك لكل شهر تسويته، فلا نقلب بطاقته على رقم واحد
  const canFlip = !!load && e.type !== "monthly";

  return (
    <section className="stage relative flex flex-col px-4 pt-1" {...swipe}>
      <div className="deck">
        {[...behind].reverse().map((x, i) => (
          <div key={x.id} aria-hidden className="deck-card" style={{ "--at": behind.length - i } as CSSProperties}>
            <div className="deck-face" />
          </div>
        ))}
        <div key={e.id} ref={front} className="deck-card is-front" style={{ "--at": 0 } as CSSProperties}>
          <div className={cx("deck-turn", back && "is-back")}>
            <article className="deck-face" inert={back}>
              <Tank level={waterLevel(face.pct, face.over, 0.07, 0.62)} over={face.over} of={e.id} drops={bundle?.items.length} />
              <div className="relative flex items-center gap-2.5 px-4 pt-3.5">
                <IconChip e={EVENT_TYPE_ICONS[e.type]} size={18} className="sm" />
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={onOpen} className="deck-open block w-full truncate text-start font-display text-xl font-bold leading-snug">
                    <span className="sr-only">فتح</span> {face.title}
                  </button>
                  <div className="flex items-center gap-1 truncate text-xs text-white/75">{face.sub}</div>
                </div>
                {canFlip && (
                  <button type="button" onClick={() => setFlipped(e.id)} className="deck-flip press relative z-10">
                    <Icon name="swap" size={15} /> القطة
                  </button>
                )}
              </div>
              <div className="relative px-4 pt-2">
                <p className="truncate text-xs text-white/75">{picked ? <><span>المصروف</span>: <span translate="no">{picked.name}</span></> : face.label}</p>
                <p className={cx("num block truncate text-start text-4xl font-bold leading-tight", (picked ? picked.planned > 0 && picked.actual > picked.planned : face.over) && "stage-warn")}>
                  {picked ? formatMoney(picked.actual, cur) : face.value}
                </p>
                {/* سطر ثابت الارتفاع: مخطط الفئة المختارة، أو أرقام الحدث */}
                <dl className="mt-1.5 grid grid-cols-3">
                  {(picked ? [{ label: "المخطط", value: formatAmount(picked.planned, cur) }, { label: "المصروف", value: formatAmount(picked.actual, cur) }, { label: "من المصروف كله", value: `${e.actualTotal > 0 ? Math.round((picked.actual / e.actualTotal) * 100) : 0}٪` }] : face.tiles).map((x) => (
                    <div key={x.label} className="min-w-0 border-s border-white/10 px-2 first:border-s-0 first:ps-0">
                      <dt className="truncate text-xs text-white/70">{x.label}</dt>
                      <dd className="num truncate text-sm font-bold leading-6">{x.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div role="group" aria-label="فئات المصروف" className="deck-chips no-scrollbar" onTouchStart={(x) => x.stopPropagation()}>
                {cats.map((c) => (
                  <button key={c.key} type="button" aria-pressed={chip === c.key} onClick={() => setChip(chip === c.key ? null : c.key)} className="deck-chip press" translate="no">
                    <i style={{ width: `${c.planned > 0 ? Math.min(100, (c.actual / c.planned) * 100) : c.actual > 0 ? 100 : 0}%` }} data-over={c.planned > 0 && c.actual > c.planned ? "" : undefined} />
                    <span>{c.name}</span>
                  </button>
                ))}
              </div>
            </article>

            {canFlip && (
              <article className="deck-face deck-back" inert={!back}>
                <div className="flex items-center gap-2.5 px-4 pt-3.5">
                  <h3 className="min-w-0 flex-1 truncate font-display text-xl font-bold">القطة</h3>
                  <button type="button" onClick={() => setFlipped(null)} className="deck-flip press relative z-10">
                    <Icon name="undo" size={15} /> رجوع للبطاقة
                  </button>
                </div>
                {back && (bundle ? <Split bundle={bundle} onOpen={onOpen} /> : <p className="px-4 pt-8 text-center text-sm text-white/75">{failed ? "تعذّر تحميل القطة. تحقق من الاتصال." : "لحظة…"}</p>)}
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
      <StageNav onPrev={go && (() => go(-1))} onNext={go && (() => go(1))} prevLabel="السابق" nextLabel="التالي" place={{ at, of: pool.length }} />
    </section>
  );
}

const ROWS = 3;

/** ظهر البطاقة: نصيب كل واحد، ثم أقل عدد من التحويلات */
function Split({ bundle, onOpen }: { bundle: EventBundle; onOpen: () => void }) {
  const cur = bundle.event.baseCurrency;
  const broken = invalidSettlementItems(bundle).length > 0;
  const people = broken ? [] : computeBalances(bundle).filter((b) => b.owed > 0 || b.paid > 0);
  const moves = broken ? [] : computeTransfers(bundle);
  const name = (id: string) => bundle.participants.find((p) => p.id === id)?.displayName ?? "—";
  return (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-3 pt-1.5">
      {broken ? (
        <p className="py-6 text-center text-sm text-white/80">راجع بيانات البنود قبل حساب القطة.</p>
      ) : !people.length ? (
        <p className="py-6 text-center text-sm text-white/80">لا مصاريف مشتركة بعد، فلا أحد عليه شيء.</p>
      ) : (
        <>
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
            <ul aria-label="أقل التحويلات" className="mt-2 space-y-1">
              {moves.slice(0, ROWS).map((m, i) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 truncate" translate="no">{name(m.fromParticipantId)}</span>
                  <span aria-label="يحوّل إلى" role="img" className="deck-move shrink-0" />
                  <span className="min-w-0 flex-1 truncate" translate="no">{name(m.toParticipantId)}</span>
                  <b className="num">{formatMoney(m.amount, cur)}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-center text-sm font-semibold text-[#86e3b9]">الحساب متسوّي، ولا تحويل باقٍ.</p>
          )}
        </>
      )}
      <button type="button" onClick={onOpen} className="press relative mt-auto min-h-9 text-sm font-semibold text-white/85 underline underline-offset-4">
        {moves.length > ROWS ? `كل التحويلات (${moves.length})` : "فتح الحدث"}
      </button>
    </div>
  );
}
