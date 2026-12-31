"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { EventBundle, EventSummary } from "@/types/budget";
import { EVENT_TYPE_ICONS } from "@/types/budget";
import { computeBalances, computeCategoryBreakdown, computeTransfers, invalidSettlementItems } from "@/lib/accounting";
import { formatAmount, formatMoney } from "@/lib/format";
import { BigMoney } from "../Scene";
import { Glyph, Icon } from "../Icon";
import { Avatar, DeleteIcon, cx } from "../ui";

export interface Details { bundle: EventBundle | null; failed: boolean }

/** ما يعرضه السطر، محسوبًا من ملخص العنصر */
export interface RowFace {
  /** الموعد والمشاركون، أو الإنجاز */
  note: ReactNode;
  value: string;
  label: ReactNode;
  over: boolean;
  /** الباقي من 0 إلى 100، وهو ارتفاع الماء */
  left: number;
  /** المشاريع: الإنجاز، وتظهر منارة صغيرة بدل الخزان */
  progress?: number;
  chips?: ReactNode;
  done?: boolean;
}

/** ألوان شرائح الفئات بترتيبها من الأكبر */
const TONES = ["#38bdf8", "#e5a95c", "#34d399", "#ff7e5f", "#a78bfa", "#f472b6", "#facc15", "#94a3b8"];

/** تفاصيل الحدث الظاهر (فئاته وقطته)، بنسخة لكل تحديث حتى لا نعيد طلبها مع كل قلبة */
const kept = new Map<string, EventBundle>();
const KEEP = 12;

export function useDetails(e: EventSummary | null, load?: (id: string) => Promise<EventBundle | null>) {
  const id = e?.id;
  const key = e ? `${e.id}:${e.updatedAt}:${e.actualTotal}:${e.plannedTotal}` : "";
  const [, redraw] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    if (!id || kept.has(key) || !latest.current) return;
    let live = true;
    // من يتنقل بين الأحداث بسرعة لا يحمّل كل واحدة مرّ عليها
    const t = window.setTimeout(() => {
      latest.current!(id)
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
  }, [key, id]);
  return { bundle: kept.get(key) ?? null, failed: failed === key };
}

/** خزان صغير بقدر الباقي */
const Vial = ({ left, over }: { left: number; over: boolean }) => (
  <span aria-hidden className="vial" data-over={over || undefined}><i style={{ height: `${over ? 100 : Math.max(5, Math.min(88, left * 0.88))}%` }} /></span>
);

const FLOORS = 5;
/** منارة صغيرة تضيء طوابقها بقدر الإنجاز */
const Tower = ({ progress }: { progress: number }) => (
  <svg aria-hidden viewBox="0 0 44 60" className="tower">
    <circle cx="22" cy="12" r="11" className="tower-glow" style={{ opacity: 0.15 + progress / 130 }} />
    <path d="M17 9 L22 3 L27 9 Z" className="tower-cap" />
    <rect x="18" y="9" width="8" height="6" rx="1" className="tower-lamp" />
    <rect x="15" y="15" width="14" height="2" rx="1" className="tower-cap" />
    {Array.from({ length: FLOORS }, (_, i) => {
      const y = 52 - (i + 1) * 7;
      const w = 7 + (5 - i) * 0.9;
      const on = Math.max(0, Math.min(1, (progress / 100) * FLOORS - i));
      return <g key={i}><path d={`M${22 - w + 0.9} ${y} H${22 + w - 0.9} L${22 + w} ${y + 6} H${22 - w} Z`} className="tower-wall" />{on > 0 && <path d={`M${22 - w + 0.9} ${y} H${22 + w - 0.9} L${22 + w} ${y + 6} H${22 - w} Z`} className="tower-lit" opacity={0.3 + on * 0.7} />}</g>;
    })}
    <path d="M4 56 Q13 50 22 53 T40 56 V60 H4 Z" className="tower-sea" />
  </svg>
);

/**
 * سطر في القائمة. الضغط يعرضه في المشهد أعلى الصفحة ويفتح تفاصيله هنا: فئات مصروفه، وخياراته، و«اقلب للقطة»
 * على نصيب كل واحد وأقل عدد من التحويلات. والضغط على المختار يفتحه. الأرقام من نفس حسابات صفحة الحدث.
 */
export function EventItem({ e, at, face, tone, on, details, onPick, onOpen, onBills, onMore, onDelete }: {
  e: EventSummary;
  at: number;
  face: RowFace;
  /** لون النوع على حافة السطر */
  tone: string;
  /** هو المعروض في المشهد */
  on: boolean;
  details?: Details;
  onPick: () => void;
  onOpen: () => void;
  onBills?: () => void;
  onMore?: () => void;
  onDelete?: () => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const back = flipped && on;
  useEffect(() => { if (!on) setFlipped(false); }, [on]);
  const bundle = on ? (details?.bundle ?? null) : null;
  const project = e.type === "project";
  // المصروف المشترك لكل شهر تسويته، فلا نقلبه على رقم واحد
  const canFlip = on && !project && e.type !== "monthly";
  const line = (
    <div className="ev-line">
      {face.progress != null ? <Tower progress={face.progress} /> : <Vial left={face.left} over={face.over} />}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <button type="button" onClick={on ? onOpen : onPick} className="ev-hit">
            {on && <span className="sr-only">فتح </span>}
            <span className="ev-icon"><Glyph e={EVENT_TYPE_ICONS[e.type]} size={17} /></span>
            <span className="truncate" translate="no">{e.name}</span>
          </button>
          <p className={cx("ev-sum", face.over && "text-over-600")}><span className="num"><BigMoney text={face.value} /></span></p>
        </div>
        <div className="flex justify-between gap-2 text-xs text-ink-500">
          <p className="flex min-w-0 gap-1 whitespace-nowrap">{face.note}</p>
          <p className="shrink-0">{face.label}</p>
        </div>
        {face.chips && <div className="mt-1.5 flex flex-wrap gap-1.5">{face.chips}</div>}
      </div>
    </div>
  );
  return (
    <li className="ev rise" data-on={on || undefined} aria-current={on ? "true" : undefined} data-back={back || undefined} style={{ "--tone": face.over ? "var(--color-over-600)" : face.done ? "var(--color-save-600)" : tone, "--d": `${Math.min(at, 8) * 40}ms` } as CSSProperties}>
      <article className="ev-face" inert={back}>
        {line}
        {on && (
          <div className="ev-more">
            {!project && bundle && <Cats bundle={bundle} cur={e.baseCurrency} spent={e.actualTotal > 0} />}
            <div className="ev-foot">
              {canFlip && <button type="button" onClick={() => setFlipped(true)} className="ev-act press"><Icon name="swap" size={16} /> اقلب للقطة</button>}
              {onBills && <button type="button" onClick={onBills} className="ev-act press"><Icon name="receipt" size={16} /> فواتير المشروع{!!e.billIds?.length && <span className="num text-xs">{e.billIds.length}</span>}</button>}
              <button type="button" onClick={onOpen} className="ev-act press">{project ? "افتح المشروع" : e.type === "monthly" ? "افتح المصروف" : "افتح الحدث"}</button>
              {onMore && <button type="button" aria-label={`خيارات ${e.name}`} onClick={onMore} className="ev-tool press"><Icon name="more" size={20} /></button>}
              {onDelete && <DeleteIcon name={e.name} onClick={onDelete} className="!w-9" />}
            </div>
          </div>
        )}
      </article>
      {canFlip && (
        <article className="ev-face ev-back" inert={!back}>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="shrink-0 text-sm font-bold text-save-600">القطة · أقل عدد تحويلات</h3>
            <span className="min-w-0 truncate text-xs text-ink-500" translate="no">{e.name}</span>
          </div>
          {bundle ? <Split bundle={bundle} /> : <p className="grid flex-1 place-items-center px-4 text-center text-sm text-ink-500">{details?.failed ? "تعذّر تحميل القطة. تحقق من الاتصال." : "لحظة…"}</p>}
          <div className="ev-foot mt-auto">
            <button type="button" onClick={() => setFlipped(false)} className="ev-act press"><Icon name="undo" size={16} /> رجوع</button>
            <button type="button" onClick={onOpen} className="ev-act press">التسوية داخل الحدث</button>
          </div>
        </article>
      )}
    </li>
  );
}

/** شرائح الفئات بقدر المصروف في كل واحدة، وقبل أول مصروف بقدر المخطط */
function Cats({ bundle, cur, spent }: { bundle: EventBundle; cur: string; spent: boolean }) {
  const [chip, setChip] = useState<string | null>(null);
  const cats = useMemo(() => {
    const all = computeCategoryBreakdown(bundle);
    const used = all.filter((c) => c.actual > 0);
    return (used.length ? used.map((c) => ({ ...c, size: c.actual })) : all.filter((c) => c.planned > 0).map((c) => ({ ...c, size: c.planned }))).sort((a, b) => b.size - a.size);
  }, [bundle]);
  if (!cats.length) return null;
  const sum = cats.reduce((n, c) => n + c.size, 0);
  const picked = cats.find((c) => c.key === chip);
  const over = !!picked && picked.planned > 0 && picked.actual > picked.planned;
  return (
    <div className="relative">
      <div role="group" aria-label="فئات المصروف" className="deck-cats" data-plan={spent ? undefined : ""}>
        {cats.map((c, i) => (
          <button key={c.key} type="button" aria-label={c.name} aria-pressed={chip === c.key} onClick={() => setChip(chip === c.key ? null : c.key)} style={{ "--cat": TONES[i % TONES.length], flexGrow: Math.max(0.04, c.size / sum) } as CSSProperties} />
        ))}
      </div>
      <p aria-live="polite" className={cx("truncate text-xs leading-5 text-ink-500", over && "!text-over-600")}>
        {picked
          ? <span className="num"><b translate="no">{picked.name}</b>: {formatMoney(picked.size, cur)}{sum > 0 && ` (${Math.round((picked.size / sum) * 100)}٪)`}{picked.actual > 0 && picked.planned > 0 && <> · <span>المخطط</span> {formatAmount(picked.planned, cur)}</>}</span>
          : <><span>{spent ? "أكثر صرف" : "أكبر بند"}</span>: <span translate="no">{cats[0].name}</span> · <span className="num">{formatMoney(cats[0].size, cur)}</span></>}
      </p>
    </div>
  );
}

const ROWS = 2;

/** ظهر السطر: نصيب كل واحد، ثم أقل عدد من التحويلات */
function Split({ bundle }: { bundle: EventBundle }) {
  const cur = bundle.event.baseCurrency;
  const broken = invalidSettlementItems(bundle).length > 0;
  const people = broken ? [] : computeBalances(bundle).filter((b) => b.owed > 0 || b.paid > 0);
  const moves = broken ? [] : computeTransfers(bundle);
  const name = (id: string) => bundle.participants.find((p) => p.id === id)?.displayName ?? "—";
  if (broken) return <p className="py-6 text-center text-sm text-ink-700">راجع بيانات البنود قبل حساب القطة.</p>;
  if (!people.length) return <p className="py-6 text-center text-sm text-ink-700">لا مصاريف مشتركة بعد، فلا أحد عليه شيء.</p>;
  return (
    <div className="min-h-0 pt-2">
      <ul aria-label="نصيب كل واحد" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" onTouchStart={(x) => x.stopPropagation()}>
        {people.map((b) => (
          <li key={b.participantId} className="flex shrink-0 items-center gap-1.5 rounded-full ev-person py-1 pe-3 ps-1">
            <Avatar name={b.displayName} size={26} />
            <span className="leading-tight">
              <span className="block max-w-24 truncate text-2xs text-ink-500" translate="no">{b.displayName}</span>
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
          {moves.length > ROWS && <li className="text-center text-xs text-ink-500">{`وباقي التحويلات ${moves.length - ROWS + 1}`}</li>}
        </ul>
      ) : (
        <p className="mt-4 text-center text-sm font-semibold text-save-600">الحساب متسوّي، ولا تحويل باقٍ.</p>
      )}
    </div>
  );
}
