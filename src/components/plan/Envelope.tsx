import type { MoneyLine } from "@/types/plan";
import { DeleteIcon, cx } from "../ui";
import { Icon } from "../Icon";

/** مظروف مصروف متغير: السائل يرتفع بقدر المصروف من السقف، ويحمرّ عند التجاوز */
export function Envelope({ line, who, money, editable, onOpen, onPay, onDelete }: { line: MoneyLine; who: string | null; money: (v: number) => string; editable: boolean; onOpen: () => void; onPay: () => void; onDelete: () => void }) {
  const spent = line.actual ?? 0;
  const capped = line.planned > 0;
  const over = capped && spent > line.planned;
  const level = over ? 100 : capped ? Math.max(5, (spent / line.planned) * 100) : spent > 0 ? 30 : 5;
  return (
    <li className="envelope" data-over={over || undefined}>
      <span aria-hidden className="envelope-water" style={{ height: `${level * 0.7}%` }} />
      <span aria-hidden className="envelope-flap" />
      <button type="button" onClick={onOpen} disabled={!editable} className="relative flex flex-1 flex-col px-3 pt-9 text-start">
        <span className={cx("block w-full truncate text-sm font-semibold text-ink-900", editable && "pe-6")}>
          {line.isPrivate && <span title="خاص" aria-label="خاص"><Icon name="lock" size={13} /> </span>}
          {line.title}
        </span>
        <b className={cx("num block w-full truncate text-start text-lg font-bold leading-7", over ? "text-over-600" : "text-ink-900")}>{money(spent)}</b>
        <span className="block w-full truncate text-xs text-ink-700">
          {over ? <span role="status" className="font-semibold text-over-600">تجاوزت بـ <span className="num">{money(spent - line.planned)}</span></span> : capped ? <>من <span className="num">{money(line.planned)}</span></> : "بلا سقف"}
        </span>
        {(who || line.note) && <span className="block w-full truncate text-xs text-ink-500">{[who, line.note].filter(Boolean).join("، ")}</span>}
      </button>
      {editable && (
        <button type="button" onClick={onPay} className="press relative m-2 mt-1.5 min-h-10 rounded-xl bg-surface/80 text-sm font-semibold text-teal-800">+ صرف</button>
      )}
      {editable && <DeleteIcon name={line.title} onClick={onDelete} className="absolute end-0 top-6" />}
    </li>
  );
}
