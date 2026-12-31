"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { EventBundle, EventSummary, Profile } from "@/types/budget";
import { EVENT_TYPE_ICONS } from "@/types/budget";
import { computeCategoryBreakdown, computeTransfers } from "@/lib/accounting";
import { myParticipantIds, phaseProgress } from "@/lib/project";
import { formatAmount, formatMoney } from "@/lib/format";
import { t } from "@/lib/i18n";
import { BigMoney, STAGES, type Stage } from "../Scene";
import { Glyph, Icon } from "../Icon";
import { DeleteIcon, cx } from "../ui";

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

/** مراحل المشروع بحالاتها */
export const stagesOf = ({ event, tasks }: EventBundle): Stage[] => (event.phases ?? []).map((p) => {
  const done = Math.round(phaseProgress(p, tasks ?? []) * 100);
  return p.status === "done" || done >= 100 ? { id: p.id, title: p.title, state: "done", note: "مكتمل" }
    : p.status === "paused" ? { id: p.id, title: p.title, state: "next", note: "متوقفة" }
    : p.status === "active" || done > 0 ? { id: p.id, title: p.title, state: "active", note: done > 0 ? `${done}٪` : "جارية" }
    : { id: p.id, title: p.title, state: "next", note: "قادمة" };
});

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
 * سطر في القائمة. الضغط يعرضه في المشهد ويفتح تفاصيله هنا في مكانه: فئات مصروفه، وخياراته، وظهره «من يدفع لمن؟»
 * إن بقي تحويل. والضغط على المختار يفتحه. الأرقام من نفس حسابات صفحة الحدث.
 */
export function EventItem({ e, at, face, tone, on, first, me, details, onPick, onOpen, onBills, onMore, onDelete }: {
  e: EventSummary;
  at: number;
  face: RowFace;
  /** لون النوع على حافة السطر */
  tone: string;
  /** هو المعروض في المشهد */
  on: boolean;
  /** طلع أول القائمة باللف في المشهد */
  first?: boolean;
  me: Profile;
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
  // المشهد يتسع لثلاث مراحل، فما زاد عنها يظهر كله هنا
  const stages = bundle && project && !e.running ? stagesOf(bundle) : [];
  // المصروف المشترك لكل شهر تسويته، فلا نقلبه على رقم واحد
  const canFlip = on && !project && e.type !== "monthly" && !!e.moves;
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
    <li className="ev rise" data-ev={e.id} data-on={on || undefined} data-first={first || undefined} aria-current={on ? "true" : undefined} data-back={back || undefined} style={{ "--tone": face.over ? "var(--color-over-600)" : face.done ? "var(--color-save-600)" : tone, "--d": `${Math.min(at, 8) * 40}ms` } as CSSProperties}>
      <article className="ev-face" inert={back}>
        {line}
        {on && (
          <div className="ev-more">
            {!project && (bundle
              ? <Cats bundle={bundle} cur={e.baseCurrency} spent={e.actualTotal > 0} />
              : !details?.failed && (e.actualTotal > 0 || e.plannedTotal > 0) && <div aria-hidden className="h-[52px]" />)}
            <div className="ev-foot">
              {canFlip && <button type="button" onClick={() => setFlipped(true)} className="ev-act press"><Icon name="swap" size={16} /> من يدفع لمن؟</button>}
              {onBills && <button type="button" onClick={onBills} className="ev-act press"><Icon name="receipt" size={16} /> فواتير المشروع{!!e.billIds?.length && <span className="num text-xs">{e.billIds.length}</span>}</button>}
              <button type="button" onClick={onOpen} className="ev-act press">{project ? "افتح المشروع" : e.type === "monthly" ? "افتح المصروف" : "افتح الحدث"}</button>
              {onMore && <button type="button" aria-label={`خيارات ${e.name}`} onClick={onMore} className="ev-tool press"><Icon name="more" size={20} /></button>}
              {onDelete && <DeleteIcon name={e.name} onClick={onDelete} className="!w-9" />}
            </div>
            {stages.length > STAGES && (
              <div className="ev-stages">
                <p className="flex justify-between gap-2 text-xs text-ink-500"><span>كل المراحل</span><span className="num">{stages.filter((x) => x.state === "done").length}/{stages.length}</span></p>
                <ul aria-label="كل المراحل">
                  {stages.map((x) => <li key={x.id} data-state={x.state} className="stage-step"><span className="min-w-0 flex-1 truncate" translate="no">{x.title}</span><span className="shrink-0 text-xs font-normal"><span className="num">{x.note}</span></span></li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </article>
      {canFlip && (
        <article className="ev-face ev-back" inert={!back}>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="shrink-0 text-sm font-bold text-save-600">من يدفع لمن؟</h3>
            <span className="min-w-0 truncate text-xs text-ink-500" translate="no">{e.name}</span>
          </div>
          {bundle ? <Pays bundle={bundle} me={me} /> : <p className="grid flex-1 place-items-center px-4 text-center text-sm text-ink-500">{details?.failed ? "تعذّر التحميل. تحقق من الاتصال." : "لحظة…"}</p>}
          <div className="ev-foot mt-auto">
            <button type="button" onClick={() => setFlipped(false)} className="ev-act press"><Icon name="undo" size={16} /> رجوع</button>
            <button type="button" onClick={onOpen} className="ev-act press">افتح الحدث</button>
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

const ROWS = 4;

/** ظهر السطر: كل تحويل باقٍ بجملة واضحة، وما يخصك أولًا */
function Pays({ bundle, me }: { bundle: EventBundle; me: Profile }) {
  const cur = bundle.event.baseCurrency;
  const mine = myParticipantIds(bundle, me);
  const name = (id: string) => bundle.participants.find((p) => p.id === id)?.displayName ?? "—";
  const all = computeTransfers(bundle)
    .map((m) => ({ ...m, side: mine.includes(m.fromParticipantId) ? "out" : mine.includes(m.toParticipantId) ? "in" : null }))
    .sort((a, b) => Number(!!b.side) - Number(!!a.side));
  const [open, setOpen] = useState(false);
  const shown = open ? all : all.slice(0, all.length > ROWS ? ROWS - 1 : ROWS);
  // ما لك وما عليك في هذا الحدث كله، ولو كان بعضه في التحويلات المطوية
  const total = (side: "in" | "out") => all.filter((m) => m.side === side).reduce((n, m) => n + m.amount, 0);
  const mineAll = all.filter((m) => m.side).length > 1 && (["in", "out"] as const).filter((side) => total(side) > 0);
  if (!all.length) return <p className="py-6 text-center text-sm font-semibold text-save-600">الحساب متسوّي، ولا تحويل باقٍ.</p>;
  return (
    <>
    {mineAll && mineAll.map((side) => (
      <p key={side} className="mt-1.5 flex justify-between gap-2 text-sm font-semibold"><span>{side === "in" ? "كل اللي لك" : "كل اللي عليك"}</span><b className={cx("num", side === "in" ? "text-save-600" : "text-over-600")}>{formatMoney(total(side), cur)}</b></p>
    ))}
    <ul aria-label="من يدفع لمن؟" className="mt-2 space-y-1.5">
      {shown.map((m, i) => (
        <li key={i} className="deck-pay" data-side={m.side ?? undefined}>
          <span className="min-w-0 flex-1 truncate" translate="no">
            {m.side === "out" ? t("عليك لـ {to}", { to: name(m.toParticipantId) }) : m.side === "in" ? t("لك عند {from}", { from: name(m.fromParticipantId) }) : t("من {from} إلى {to}", { from: name(m.fromParticipantId), to: name(m.toParticipantId) })}
          </span>
          <b className="num shrink-0">{formatMoney(m.amount, cur)}</b>
        </li>
      ))}
    </ul>
    {all.length > ROWS && (
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="ev-act press mt-2 w-full">{open ? "اعرض أقل" : `اعرض الباقي (${all.length - shown.length})`}</button>
    )}
    </>
  );
}
