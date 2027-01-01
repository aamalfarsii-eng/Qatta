import type { MoneyLine } from "@/types/plan";
import { CATEGORY_ICONS } from "@/types/budget";
import { guessCategory } from "@/lib/categoryGuess";
import { DeleteIcon, cx } from "../ui";
import { Glyph, Icon } from "../Icon";
import { Tank } from "../visual/Tank";
import { getLang } from "@/lib/i18n";

const R = 46;
const TICKS = 24;

/**
 * مصروف من مصاريف الشهر على شكل كرة مائية مثل كرة الشهر: الماء بقدر الباقي من السقف وينزل مع الصرف ويحمرّ عند التجاوز،
 * وحولها قوس بقدر ما صُرف من السقف. الضغط عليها يفتح سطرها تحتها، والضغط مرة ثانية يسكّره.
 */
export function Envelope({ line, open, money, amount, onPick }: { line: MoneyLine; at: number; open: boolean; money: (v: number) => string; amount: (v: number) => string; onPick: () => void }) {
  const fixed = line.kind === "fixed";
  const spent = line.actual ?? 0;
  const capped = line.planned > 0;
  // الثابت: الماء بقدر الباقي من السداد وساكن. المتغير: الماء بقدر الباقي من السقف ويتحرك
  const paid = fixed && capped && spent >= line.planned - 0.004;
  const over = !fixed && capped && spent > line.planned;
  const used = capped ? Math.min(1, spent / line.planned) : 0;
  const level = fixed ? (paid ? 0.06 : Math.max(0.06, 1 - used)) : over ? 0.12 : capped ? Math.max(0.06, 1 - used) : 0.3;
  const kind = guessCategory(line.title);
  // القوس من أعلى الكرة باتجاه القراءة بقدر ما صُرف
  const side = getLang() === "en" ? 1 : -1;
  const at = (f: number, r: number) => ({ x: +(Math.sin(f * 2 * Math.PI) * r * side).toFixed(2), y: +(-Math.cos(f * 2 * Math.PI) * r).toFixed(2) });
  const end = at(used, R);
  // الثابت اللي انصرف عليه أكثر من مبلغه يبيّن كم دفعت فعلاً، عشان الزيادة ما تختفي
  const extra = fixed && spent > line.planned + 0.004 ? Math.round((spent - line.planned) * 100) / 100 : 0;
  const label = fixed ? (extra ? "دفعت" : paid ? "مدفوع" : spent > 0 ? "باقي" : "يندفع") : !capped ? "صرفت" : over ? "تجاوزت" : "باقي";
  const shown = fixed ? (paid ? spent : line.planned - spent) : !capped ? spent : Math.abs(line.planned - spent);
  return (
    <li className="envelope" data-over={over || undefined} data-open={open || undefined} data-fixed={fixed || undefined}>
      <button type="button" aria-expanded={open} onClick={onPick} className="press block w-full text-start">
        <span className="env-globe" data-over={over || undefined} data-fixed={fixed || undefined} data-paid={paid || undefined}>
          <svg aria-hidden viewBox="-62 -62 124 124">
            {Array.from({ length: TICKS }, (_, i) => {
              const a = at(i / TICKS, R + 4), b = at(i / TICKS, R + 8);
              return <path key={i} d={`M${a.x} ${a.y} L${b.x} ${b.y}`} className="globe-tick" />;
            })}
            {capped && (over || used >= 0.999 ? <circle r={R} className="globe-arc" /> : used > 0.01 && <path d={`M0 ${-R} A${R} ${R} 0 ${used > 0.5 ? 1 : 0} ${side === 1 ? 1 : 0} ${end.x} ${end.y}`} className="globe-arc" />)}
          </svg>
          <span className="env-ball">
            <Tank key={fixed ? "calm" : "live"} level={level} over={over} of={line.id} alive={!fixed} calm={fixed} />
            <span aria-hidden className="globe-shade" />
            <span className="env-ball-text">
              {fixed ? <Icon name={paid ? "check" : "lock"} size={16} /> : kind ? <Glyph e={CATEGORY_ICONS[kind]} size={16} /> : <Icon name="receipt" size={16} />}
              <small>{label}</small>
              <b className="num">{amount(shown)}</b>
            </span>
          </span>
        </span>
        <span className="env-caption">
          <span className="block w-full truncate text-sm font-semibold text-ink-900">
            {line.isPrivate && <span title="خاص" aria-label="خاص"><Icon name="lock" size={13} /> </span>}
            {line.title}
          </span>
          <span className="block w-full truncate text-xs text-ink-700">
            {fixed ? <span className={extra ? "text-over-600" : undefined}>{extra ? `زاد ${amount(extra)} عن ${amount(line.planned)}` : line.day ? `ثابت · يوم ${line.day}` : "ثابت كل شهر"}</span> : capped ? <><span className="num">{amount(spent)}</span> <span>من</span> <span className="num">{amount(line.planned)}</span></> : <span>بلا سقف</span>}
          </span>
          <span className="sr-only">{money(spent)}</span>
        </span>
      </button>
    </li>
  );
}

export function EnvelopeLine({ line, who, money, editable, onOpen, onPay, onDelete }: { line: MoneyLine; who: string | null; money: (v: number) => string; editable: boolean; onOpen: () => void; onPay: () => void; onDelete: () => void }) {
  const left = line.planned - (line.actual ?? 0);
  const more = [who, line.note].filter(Boolean).join("، ");
  return (
    <li className="envelope-line">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink-900">{line.title}</p>
        <p className={cx("truncate text-xs font-semibold", left < 0 && line.planned > 0 ? "text-over-600" : "text-save-600")}>
          {line.planned > 0 ? <>{left < 0 ? "تجاوزت بـ" : "متبقي"} <span className="num">{money(Math.abs(left))}</span></> : <span className="text-ink-500">بلا سقف</span>}
        </p>
        {more && <p className="truncate text-xs text-ink-500">{more}</p>}
      </div>
      {editable && (
        <div className="flex shrink-0 items-center">
          <button type="button" onClick={onPay} className="envelope-pay press">+ صرف</button>
          <button type="button" aria-label={`تعديل ${line.title}`} onClick={onOpen} className="press grid h-11 w-10 place-items-center rounded-full text-ink-500"><Icon name="pen" size={18} /></button>
          <DeleteIcon name={line.title} onClick={onDelete} />
        </div>
      )}
    </li>
  );
}
