"use client";

import { useEffect, useRef } from "react";
import { landDots, toVec } from "@/lib/globe";
import { Metals, type Paint } from "./Metals";

const R = 60, CX = 100, CY = 88;
const HOME = toVec(24.7, 46.7);
/** مدار الطائرة: ميله وفتحته */
const TILT = -0.34, RX = 88, RY = 25;

/**
 * السفر: كرة أرضية نحاسية على حاملها، مدنها منوّرة بقدر الباقي من الميزانية، وطائرة تدور حولها.
 * الدبوس المرجاني على بلدنا. الرسم على لوحة واحدة بـ24 إطارًا، ويقف خارج الشاشة ومع «تقليل الحركة».
 */
export function Globe({ left }: { /** 0..1 */ left: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const dots = landDots();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const k = (el.clientWidth * dpr) / 200;
    el.width = 200 * k;
    el.height = 220 * k;
    const draw = (t: number) => {
      const turn = -0.72 + Math.sin(t / 9) * 0.62; // يتأرجح حول الجزيرة العربية
      const tip = 0.36;
      const see = (v: { x: number; y: number; z: number }) => {
        const x = v.x * Math.cos(turn) + v.z * Math.sin(turn);
        const z0 = v.z * Math.cos(turn) - v.x * Math.sin(turn);
        return { x: CX + x * R, y: CY - (v.y * Math.cos(tip) - z0 * Math.sin(tip)) * R, z: v.y * Math.sin(tip) + z0 * Math.cos(tip), side: x };
      };
      const orbit = (a: number) => {
        const x = Math.cos(a) * RX, y = Math.sin(a) * RY;
        return { x: CX + x * Math.cos(TILT) - y * Math.sin(TILT), y: CY + x * Math.sin(TILT) + y * Math.cos(TILT), front: Math.sin(a) > 0 };
      };
      g.setTransform(k, 0, 0, k, 0, 0);
      g.clearRect(0, 0, 200, 220);
      const fly = t * 0.42;
      const inside = (p: { x: number; y: number }) => Math.hypot(p.x - CX, p.y - CY) < R + 1;
      // خط السير: منقّط، ويلمع خلف الطائرة
      const trail = (front: boolean) => {
        for (let i = 0; i < 96; i++) {
          const a = (i / 96) * Math.PI * 2, p = orbit(a);
          if (p.front !== front || (!front && inside(p))) continue;
          const behind = ((((fly - a) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
          const glow = Math.max(0, 1 - behind * 2.6);
          g.globalAlpha = (front ? 0.34 : 0.14) + glow * (front ? 0.66 : 0.3);
          g.fillStyle = glow > 0.05 ? "#ffd9a0" : "#d9b27c";
          g.beginPath(); g.arc(p.x, p.y, 0.62 + glow * 0.75, 0, 7); g.fill();
        }
      };
      const plane = () => {
        const p = orbit(fly), q = orbit(fly + 0.03);
        const s = p.front ? 1 : 0.72;
        if (!p.front && inside(p)) return;
        g.globalAlpha = 1;
        g.save(); g.translate(p.x, p.y); g.rotate(Math.atan2(q.y - p.y, q.x - p.x)); g.scale(s * 1.08, s * 1.08 * (0.72 + 0.28 * Math.abs(Math.sin(fly))));
        g.shadowColor = "rgb(255 190 110 / 0.9)"; g.shadowBlur = 7 * k;
        const skin = g.createLinearGradient(0, -9, 0, 9);
        skin.addColorStop(0, "#fff8ea"); skin.addColorStop(0.5, "#f4cc93"); skin.addColorStop(1, "#b97a3a");
        g.fillStyle = skin;
        g.fill(JET); g.shadowBlur = 0; g.fillStyle = "#3a2410"; g.fill(CABIN); g.fillStyle = "#ff7050"; g.fill(TAIL);
        g.restore();
      };
      const front = orbit(fly).front;
      trail(false);
      if (!front) plane();
      for (const d of dots) {
        const p = see(d);
        if (p.z < 0.04) continue;
        const on = d.rank < left;
        const shade = Math.min(1, 0.25 + p.z * 0.9) * (0.62 - p.side * 0.5);
        g.globalAlpha = on ? Math.min(1, 0.45 + p.z * 0.6) : Math.max(0.16, shade * 0.62);
        g.fillStyle = on ? (d.rank < left * 0.3 ? "#fff0cf" : "#ffc677") : "#b98a58";
        g.beginPath(); g.arc(p.x, p.y, (on ? 1.28 : 1.0) * (0.55 + p.z * 0.45), 0, 7); g.fill();
      }
      const h = see(HOME);
      if (h.z > 0) {
        const beat = (t * 0.55) % 1;
        g.strokeStyle = "#ff7e5f"; g.lineWidth = 0.9; g.globalAlpha = (1 - beat) * 0.9;
        g.beginPath(); g.ellipse(h.x, h.y, 2 + beat * 9, (2 + beat * 9) * Math.max(0.35, h.z), 0, 0, 7); g.stroke();
        g.globalAlpha = 1; g.fillStyle = "#ff7e5f"; g.beginPath(); g.arc(h.x, h.y - 8, 3.5, Math.PI * 0.86, Math.PI * 2.14); g.lineTo(h.x, h.y); g.closePath(); g.fill();
        g.fillStyle = "#fff3e2"; g.beginPath(); g.arc(h.x, h.y - 8.2, 1.3, 0, 7); g.fill();
      }
      trail(true);
      if (front) plane();
      g.globalAlpha = 1;
    };
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) return draw(2.6);
    let raf = 0, last = 0, seen = true;
    const began = performance.now() - 2600;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!seen || now - last < 40) return;
      last = now;
      draw((now - began) / 1000);
    };
    draw(2.6);
    raf = requestAnimationFrame(tick);
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    io.observe(el);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [left]);
  return (
    <>
      <svg viewBox="0 0 200 220">{globeBody}</svg>
      <canvas ref={ref} />
    </>
  );
}

// الطائرة من فوق، أنفها لليمين
const path = (d: string) => (typeof Path2D === "undefined" ? (null as unknown as Path2D) : new Path2D(d));
const JET = path("M13 0 C12 -1.7 9 -2.1 5.500 -2.100 L2.500 -2.100 L-3.500 -11 L-6.300 -11 L-3.200 -2.100 L-8 -1.700 L-10.500 -4.600 L-12.300 -4.600 L-11 0 L-12.300 4.600 L-10.500 4.600 L-8 1.700 L-3.200 2.100 L-6.300 11 L-3.500 11 L2.500 2.100 L5.500 2.100 C9 2.100 12 1.700 13 0 Z");
const CABIN = path("M10.300 -0.900 L8.600 -1.200 V1.200 L10.300 0.900 Z");
const TAIL = path("M-12.300 -4.600 L-10.500 -4.600 L-9 -2.800 L-11.500 -2.800 Z M-12.300 4.600 L-10.500 4.600 L-9 2.800 L-11.500 2.800 Z");

const globeBody = (
  <Metals>
    {(u: Paint) => (
      <>
        {/* الحامل */}
        <path d="M96.500 158 H103.500 L106 186 H94 Z" fill={u("copper")} />
        <ellipse cx="100" cy="172" rx="6.500" ry="3.200" fill={u("copper")} />
        <path d="M78 196 C79 188 89 186 92 184 H108 C111 186 121 188 122 196 Z" fill={u("copper")} />
        <path d="M68 197 H132 L136 205 H64 Z" fill={u("wall")} />
        <rect x="67" y="195" width="66" height="2.800" rx="1.400" fill={u("copper")} />
        <rect x="62" y="204" width="76" height="3" rx="1.500" fill={u("copper")} opacity="0.85" />
        {/* قوس الطول */}
        <g transform="rotate(20 100 88)">
          <path d="M100 17 A71 71 0 0 1 100 159" fill="none" stroke={u("arc")} strokeWidth="5" strokeLinecap="round" />
          <path d="M100 17 A71 71 0 0 1 100 159" fill="none" stroke="#3b2612" strokeWidth="0.700" strokeDasharray="0.700 5.490" opacity="0.800" transform="translate(-0.800 0)" />
          <path d="M100 13 V29 M100 147 V163" stroke="#f0c386" strokeWidth="2.200" strokeLinecap="round" />
          <circle cx="100" cy="13" r="3" fill={u("copper")} /><circle cx="100" cy="163" r="3" fill={u("copper")} />
        </g>
        <circle cx={CX} cy={CY} r="86" fill={u("halo")} />
        <circle cx={CX} cy={CY} r={R} fill={u("ball")} />
        <g fill="none" stroke="#e5a95c" strokeOpacity="0.130" strokeWidth="0.500">
          <ellipse cx={CX} cy={CY} rx={R} ry="21" /><ellipse cx={CX} cy={CY - 29} rx="52" ry="18" /><ellipse cx={CX} cy={CY + 29} rx="52" ry="18" />
        </g>
        <circle cx={CX} cy={CY} r={R - 0.6} fill="none" stroke={u("rim")} strokeWidth="1.500" />
        <ellipse cx="78" cy="54" rx="24" ry="13" transform="rotate(-38 78 54)" fill={u("shine")} />
      </>
    )}
  </Metals>
);
