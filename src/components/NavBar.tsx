"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Icon, type IconName } from "./Icon";
import { Chevron } from "./Scene";
import { afterBack, pushBack } from "@/lib/backStack";
import { Sheet, cx } from "./ui";

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  active?: boolean;
  onClick: () => void;
}

/** عرض خانة زر الإضافة في المنتصف */
const ADD = "76px";

/** موضع ضوء التبويب: نسبة من عرض الشريط، فلا يحتاج قياسًا ولا حسابًا مع كل إطار */
function lampStyle(index: number, start: number, end: number): CSSProperties {
  const side = end || start < 0 ? `(100% - ${ADD}) / 2` : "100%";
  return index < start
    ? { insetInlineStart: `calc(${side} * ${index} / ${start})`, width: `calc(${side} / ${start})` }
    : { insetInlineStart: `calc((100% + ${ADD}) / 2 + ${side} * ${index - start} / ${end})`, width: `calc(${side} / ${end})` };
}

/**
 * الشريط السفلي: زجاج داكن منحوت بعرض الشاشة ملتصق بأسفلها، حده العلوي نحاسي رفيع، ونقطة ضوء نحاسية تنزلق تحت التبويب المفتوح.
 * زر الإضافة المرجاني في المنتصف دائمًا. الصفحات تحجز تحته مسافة (pb-nav) حتى لا يغطي آخر بطاقة.
 */
export function NavBar({ items, add, context, extra }: {
  items: NavItem[];
  extra?: NavItem[];
  add?: { label: string; onClick: () => void; /** ورقة الإضافة مفتوحة: تدور علامة + */ open?: boolean } | null;
  /** داخل حدث أو مشروع: سطر فوق الشريط باسم المساحة وزر رجوع للقسم */
  context?: { back: string; name: string; onBack: () => void };
}) {
  const [compact, setCompact] = useState(false);
  const [menu, setMenu] = useState<"accounts" | "more" | null>(null);
  useEffect(() => {
    if (menu) return pushBack(() => setMenu(null));
  },[menu]);
  const [direct, setDirect] = useState(() => {
    try { return localStorage.getItem("hisba:direct-tabs") === "1"; } catch { return false; }
  });
  const [home, ...accounts] = items;
  const mobile: NavItem[] = extra && !direct ? [
    home,
    {key:"accounts",label:"حساباتي",icon:"grid",active:accounts.some(i=>i.active),onClick:()=>setMenu("accounts")},
    extra[0],
    {key:"more",label:"المزيد",icon:"more",active:extra.some(i=>i.active),onClick:()=>setMenu("more")},
  ] : items;
  const half = Math.ceil(mobile.length / 2);
  const start = add ? mobile.slice(0, half) : mobile;
  const end = add ? mobile.slice(half) : [];
  const on = mobile.findIndex((i) => i.active);
  const group = (list: NavItem[]) => (
    <div className="flex min-w-0 flex-1 basis-0">
      {list.map((it) => (
        <button key={it.key} type="button" onClick={it.onClick} data-nav={it.key} aria-current={it.active ? "page" : undefined} className={cx("nav-item", it.active && "is-on")}>
          <Icon name={it.icon} size={22} />
          <span className="w-full truncate text-center -mb-1 text-xs font-semibold leading-5">{it.label}</span>
        </button>
      ))}
    </div>
  );

  return (
    <>
    {extra && <>
      <nav aria-label="القائمة الجانبية" className="hisba-rail" data-compact={compact || undefined}>
        <button type="button" aria-expanded={!compact} aria-label={compact ? "توسيع القائمة" : "طي القائمة"} onClick={()=>setCompact(!compact)}>
          <Chevron to={compact ? "end" : "start"}/><span>{compact ? "توسيع القائمة" : "طي القائمة"}</span>
        </button>
        {[...items,...extra].map(it=><button type="button" key={it.key} aria-current={it.active ? "page" : undefined}
          title={it.label} aria-label={it.label} onClick={it.onClick}><Icon name={it.icon} size={21}/><span>{it.label}</span></button>)}
        {add && <button className="btn-primary" type="button" title={add.label} aria-label={add.label} onClick={add.onClick}><Icon name="plus" size={22}/><span>{add.label}</span></button>}
      </nav>
      <Sheet open={!!menu} onClose={()=>setMenu(null)} title={menu==="accounts" ? "حساباتي" : "المزيد"}>
        <div className="grid gap-2">
          {(menu==="accounts" ? accounts : extra.slice(1)).map(it => <button type="button" key={it.key}
            className="press flex min-h-12 items-center gap-3 rounded-2xl bg-sand-50 px-4 font-semibold" onClick={()=>{setMenu(null);void afterBack().then(it.onClick);}}>
            <Icon name={it.icon} size={20}/>{it.label}
          </button>)}
          {menu==="more" && <button type="button" className="press min-h-12 text-sm text-teal-800" onClick={()=>{
            setMenu(null); setDirect(true);
            try { localStorage.setItem("hisba:direct-tabs","1"); } catch { /* optional */ }
          }}>إظهار الأقسام مباشرة في الشريط</button>}
        </div>
      </Sheet>
    </>}
    <nav aria-label="القائمة" className={cx("nav-bar", add && "has-add", extra && "dash-mobile")}>
      {context && (
        <div className="nav-context">
          <div>
            <button type="button" onClick={context.onBack} className="press"><Chevron to="start" size={14} />{context.back}</button>
            <b translate="no">{context.name}</b>
          </div>
        </div>
      )}
      <span aria-hidden className="nav-glass" />
      <div className="nav-row">
        {on >= 0 && <span aria-hidden className="nav-lamp" style={lampStyle(on, start.length, end.length)} />}
        {group(start)}
        {add && (
          <div className="nav-well">
            <button type="button" onClick={add.onClick} aria-label={add.label} title={add.label} data-open={add.open || undefined} className="nav-add press">
              <Icon name="plus" size={27} />
            </button>
          </div>
        )}
        {end.length > 0 && group(end)}
        {add && !end.length && <div className="flex-1" />}
      </div>
    </nav>
    {extra && direct && <button type="button" className="restore-menu press" onClick={()=>{
      setDirect(false);
      try { localStorage.removeItem("hisba:direct-tabs"); } catch { /* optional */ }
    }}>تجميع الأقسام في حساباتي</button>}
    </>
  );
}
