"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Icon, type IconName } from "./Icon";
import { Chevron } from "./Scene";
import { cx } from "./ui";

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
const RAIL_KEY = "hisba-rail";
/** على الكمبيوتر الشريط قائمة جانبية، ويقدر المستخدم يطويها لأيقونات فقط */
function useRail(): [boolean, () => void] {
  const [mini, setMini] = useState(false);
  useEffect(() => {
    let v = false;
    try { v = window.localStorage.getItem(RAIL_KEY) === "mini"; } catch { /* */ }
    setMini(v);
  }, []);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-rail-mini", mini);
  }, [mini]);
  const toggle = () => setMini((m) => {
    try { window.localStorage.setItem(RAIL_KEY, m ? "full" : "mini"); } catch { /* */ }
    return !m;
  });
  return [mini, toggle];
}

/** تحت عرض الكمبيوتر (64rem) نعرض قائمة الجوال إن وُجدت */
function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 63.99rem)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

export function NavBar({ items: wide, add, context, rail, phone: phoneItems }: {
  items: NavItem[];
  add?: { label: string; onClick: () => void; /** ورقة الإضافة مفتوحة: تدور علامة + */ open?: boolean } | null;
  /** داخل حدث أو مشروع: سطر فوق الشريط باسم المساحة وزر رجوع للقسم */
  context?: { back: string; name: string; onBack: () => void };
  /** روابط إضافية تطلع في القائمة الجانبية على الكمبيوتر فقط */
  rail?: NavItem[];
  /** تبويبات الجوال: تحل محل items تحت 64rem */
  phone?: NavItem[];
}) {
  const [mini, toggleMini] = useRail();
  const onPhone = usePhone();
  const items = onPhone && phoneItems ? phoneItems : wide;
  const half = Math.ceil(items.length / 2);
  const start = add ? items.slice(0, half) : items;
  const end = add ? items.slice(half) : [];
  const on = items.findIndex((i) => i.active);
  const group = (list: NavItem[]) => (
    <div className="flex min-w-0 flex-1 basis-0">
      {list.map((it) => (
        <button key={it.key} type="button" onClick={it.onClick} data-nav={it.key} title={it.label} aria-current={it.active ? "page" : undefined} className={cx("nav-item", it.active && "is-on")}>
          <Icon name={it.icon} size={22} />
          <span className="w-full truncate text-center -mb-1 text-xs font-semibold leading-5">{it.label}</span>
        </button>
      ))}
    </div>
  );

  return (
    <nav aria-label="القائمة" className={cx("nav-bar", add && "has-add")}>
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
              <span className="nav-add-label">{add.label}</span>
            </button>
          </div>
        )}
        {end.length > 0 && group(end)}
        {add && !end.length && <div className="flex-1" />}
      </div>
      {rail && rail.length > 0 && <div className="nav-rail-extra">{group(rail)}</div>}
      <button type="button" onClick={toggleMini} className="nav-rail-toggle press" aria-expanded={!mini} title={mini ? "فتح القائمة" : "طي القائمة"}>
        <Chevron to={mini ? "end" : "start"} size={16} />
        <span>{mini ? "فتح القائمة" : "طي القائمة"}</span>
      </button>
    </nav>
  );
}
