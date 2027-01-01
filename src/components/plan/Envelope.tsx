import type { CSSProperties } from "react";
import type { MoneyLine } from "@/types/plan";
import { CATEGORY_ICONS } from "@/types/budget";
import { guessCategory } from "@/lib/categoryGuess";
import { DeleteIcon, cx } from "../ui";
import { Glyph, Icon } from "../Icon";

/** لون كل مظروف بترتيبه، حتى يُعرف من لونه */
const TONES = ["56 189 248", "52 211 153", "255 126 95", "229 169 92", "167 139 250", "244 114 182"];

/** مصروف من مصاريف الشهر على شكل كرة: الماء بقدر الباقي من السقف وينزل مع الصرف، ويمتلئ أحمر عند التجاوز. الضغط عليها يفتح سطرها تحتها */
export function Envelope({ line, at, open, money, amount, onPick }: { line: MoneyLine; at: number; open: boolean; money: (v: number) => string; amount: (v: number) => string; onPick: () => void }) {
  const spent = line.actual ?? 0;
  const capped = line.planned > 0;
  const over = capped && spent > line.planned;
  const left = capped ? Math.max(0, 1 - spent / line.planned) * 100 : 0;
  const level = over ? 100 : capped ? Math.max(4, left) : 30;
  const kind = guessCategory(line.title);
  return (
    <li className="envelope" data-over={over || undefined} data-open={open || undefined} style={{ "--tone": TONES[at % TONES.length] } as CSSProperties}>
      <button type="button" aria-expanded={open} onClick={onPick} className="press block w-full text-start">
        {/* كرة يملاها الماء بقدر الباقي من السقف، وتحمرّ عند التجاوز */}
        <span className="env-globe">
          <span aria-hidden className="envelope-water" style={{ height: `${level}%` }} />
          <span className="env-globe-text">
            <span className="envelope-top">{kind ? <Glyph e={CATEGORY_ICONS[kind]} size={18} /> : <Icon name="receipt" size={18} />}</span>
            <b className="num">{!capped ? "بلا سقف" : over ? "تجاوز" : `${Math.round(left)}٪`}</b>
          </span>
        </span>
        <span className="env-caption">
          <span className="block w-full truncate text-sm font-semibold text-ink-900">
            {line.isPrivate && <span title="خاص" aria-label="خاص"><Icon name="lock" size={13} /> </span>}
            {line.title}
          </span>
          <span className="block w-full truncate text-xs text-ink-700">{capped ? <><span className="num">{amount(spent)}</span> <span>من</span> <span className="num">{amount(line.planned)}</span></> : <span className="num">{money(spent)}</span>}</span>
        </span>
      </button>
    </li>
  );
}

/** سطر المظروف المفتوح: الباقي منه، والصرف والتعديل والحذف */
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
