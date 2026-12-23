"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { NAV_H, navPath } from "@/lib/navShape";
import { Icon, type IconName } from "./Icon";
import { cx } from "./ui";

export interface NavItem {
  key: string;
  label: string;
  icon: IconName;
  active?: boolean;
  onClick: () => void;
}

/**
 * الشريط السفلي العائم: زجاج داكن تنحني حافته حول كرة مضيئة تحمل أيقونة التبويب الفعّال،
 * والكرة تنزلق بينها بحركة نابضة. زر الإضافة بالنص.
 * الصفحات تحجز تحته مسافة (pb-nav) عشان ما يغطي آخر بطاقة.
 */
export function NavBar({ items, add }: { items: NavItem[]; add?: { label: string; onClick: () => void } | null }) {
  const half = Math.ceil(items.length / 2);
  const start = add ? items.slice(0, half) : items;
  const end = add ? items.slice(half) : [];
  const activeKey = items.find((i) => i.active)?.key ?? null;
  const { nav, glass, edge, orb, light, lightId } = useNotch(activeKey, `${items.length}${add ? "+" : ""}`);

  return (
    <div className="nav-float pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3">
      <nav ref={nav} aria-label="القائمة" className="nav-pill pointer-events-auto relative flex w-full max-w-md items-stretch px-1.5" style={{ height: NAV_H }}>
        <span aria-hidden className="nav-shadow" />
        <span aria-hidden ref={glass} className="nav-glass" />
        <svg aria-hidden className="nav-edge" width="100%" height={NAV_H}>
          <defs>
            <radialGradient ref={light} id={lightId} gradientUnits="userSpaceOnUse" cx="0" cy="10" r="62">
              <stop offset="0.35" stopColor="var(--nav-glow)" />
              <stop offset="1" stopColor="var(--nav-glow)" stopOpacity="0" />
            </radialGradient>
          </defs>
          <g ref={edge} fill="none">
            <path stroke="rgb(255 255 255 / 0.26)" strokeWidth="1" />
            <path stroke={`url(#${lightId})`} strokeWidth="9" opacity="0.14" />
            <path stroke={`url(#${lightId})`} strokeWidth="4.5" opacity="0.28" />
            <path stroke={`url(#${lightId})`} strokeWidth="1.6" />
          </g>
        </svg>
        <span aria-hidden ref={orb} className="nav-orb" />
        {start.map((it) => (
          <NavButton key={it.key} item={it} />
        ))}
        {add && (
          <div className="flex shrink-0 items-center justify-center px-1.5">
            <button onClick={add.onClick} aria-label={add.label} title={add.label} className="press nav-add grid h-12 w-12 place-items-center rounded-full">
              <Icon name="plus" size={25} />
            </button>
          </div>
        )}
        {end.map((it) => (
          <NavButton key={it.key} item={it} />
        ))}
      </nav>
    </div>
  );
}

function NavButton({ item }: { item: NavItem }) {
  return (
    <button
      onClick={item.onClick}
      data-nav={item.key}
      aria-current={item.active ? "page" : undefined}
      className={cx("nav-item flex min-w-0 flex-1 flex-col items-center pt-3", item.active && "is-on")}
    >
      <Icon name={item.icon} size={22} />
      <span className="w-full truncate text-center text-xs font-semibold leading-[1.7]">{item.label}</span>
    </button>
  );
}

/**
 * يحرّك الانحناءة والكرة معًا بنابض واحد. نكتب على العناصر مباشرة بدل حالة React
 * حتى لا يعاد رسم الشريط مع كل إطار، ويتوقف الحساب تمامًا بعد ما تستقر الكرة.
 */
function useNotch(activeKey: string | null, layout: string) {
  const nav = useRef<HTMLElement>(null);
  const glass = useRef<HTMLSpanElement>(null);
  const edge = useRef<SVGGElement>(null);
  const orb = useRef<HTMLSpanElement>(null);
  const light = useRef<SVGRadialGradientElement>(null);
  const lightId = `nav-light-${useId().replace(/[^\w-]/g, "")}`;
  const now = useRef({ x: 0, vx: 0, open: 0, ready: false, frame: 0 });

  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const s = now.current;

    const paint = () => {
      const d = navPath(el.clientWidth, s.x, s.open);
      edge.current?.childNodes.forEach((p) => (p as SVGPathElement).setAttribute("d", d));
      if (glass.current) glass.current.style.clipPath = `path("${d}")`;
      light.current?.setAttribute("cx", s.x.toFixed(1));
      light.current?.setAttribute("r", String(62 * s.open));
      if (orb.current) {
        orb.current.style.transform = `translate3d(${s.x.toFixed(2)}px, 0, 0) scale(${s.open.toFixed(3)})`;
      }
    };
    const target = () => {
      const on = activeKey === null ? null : el.querySelector<HTMLElement>(".nav-item.is-on");
      return on ? on.offsetLeft + on.offsetWidth / 2 : null;
    };
    const snap = () => {
      cancelAnimationFrame(s.frame);
      const to = target();
      if (to !== null) s.x = to;
      s.vx = 0;
      s.open = to === null ? 0 : 1;
      s.ready = el.clientWidth > 0;
      paint();
    };

    const to = target();
    if (!s.ready || window.matchMedia("(prefers-reduced-motion: reduce)").matches) snap();
    else {
      const goal = to ?? s.x;
      const open = to === null ? 0 : 1;
      if (s.open < 0.05) s.x = goal;
      let last = performance.now();
      const tick = (t: number) => {
        // خطوات ثابتة صغيرة: نفس الحركة على شاشات 60 و120 هرتز
        let left = Math.min(Math.max(t - last, 0), 48) / 1000;
        last = t;
        while (left > 0) {
          const dt = Math.min(left, 0.004);
          s.vx += ((goal - s.x) * 240 - s.vx * 24) * dt;
          s.x += s.vx * dt;
          s.open += (open - s.open) * 14 * dt;
          left -= dt;
        }
        if (Math.abs(goal - s.x) < 0.2 && Math.abs(s.vx) < 4 && Math.abs(open - s.open) < 0.01) return snap();
        paint();
        s.frame = requestAnimationFrame(tick);
      };
      s.frame = requestAnimationFrame(tick);
    }

    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      snap();
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(s.frame);
      ro.disconnect();
    };
  }, [activeKey, layout]);

  return { nav, glass, edge, orb, light, lightId };
}
