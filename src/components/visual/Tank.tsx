"use client";

import { useEffect, useRef, type RefObject } from "react";
import { isStill, makeSurface, splash, stepSurface } from "@/lib/water";
import { cx } from "../ui";
import { reducedMotion } from "../motion";

const COLS = 56;
/** إيقاع الموج الهادئ. اللمس والعملة يرفعانه لإيقاع الشاشة حتى يسكن السطح */
const IDLE_MS = 48;
/** مشهد فيه قارب ورقم يطفوان: إيقاعه أنعم حتى لا تتقطع حركتهما */
const SCENE_MS = 26;

interface Coin { x: number; y: number; vy: number; spin: number; wet: number }

/**
 * ماء تفاعلي يملأ العنصر الذي يحويه: يتموّج من نقطة اللمس، ويحمرّ عند التجاوز، وتسقط فيه عملة كلما زاد `drops`.
 * يقف الرسم تمامًا إذا خرج عن الشاشة أو اختفت الصفحة، ومع «تقليل الحركة» يُرسم مرة واحدة ساكنًا.
 * زخرفة فقط: الأرقام مكتوبة فوقه، فهو مخفي عن قارئ الشاشة.
 */
export function Tank({ level, over = false, drops, of, className, alive = false, boat = false, rider, calm = false }: {
  /** ماء ساكن بلا موج ولا حركة (مثل الالتزامات الثابتة) */
  calm?: boolean;
  /** ارتفاع الماء بين 0 و1 */
  level: number;
  over?: boolean;
  /** عدد المصاريف: زيادته تسقط عملة */
  drops?: number;
  /** ما الذي يعرضه الخزان (معرّف الحدث أو الشهر). تغيّره لا يُحسب إضافة */
  of?: string;
  className?: string;
  /** فقاعات ونقاط ضوء تسبح في الماء */
  alive?: boolean;
  /** قارب شراعي يركب الموج */
  boat?: boolean;
  /** نص يطفو مع السطح ويميل معه: داخل الماء، أو فوقه إذا كان الماء ضحلًا */
  rider?: RefObject<HTMLElement | null>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const want = useRef({ level, over });
  const wake = useRef<() => void>(() => undefined);
  const drop = useRef<() => void>(() => undefined);

  useEffect(() => {
    want.current = { level, over };
    wake.current();
  }, [level, over]);

  const seen = useRef({ of, drops });
  useEffect(() => {
    const was = seen.current;
    seen.current = { of, drops };
    if (was.of !== of || was.drops == null || drops == null || drops <= was.drops) return;
    // ننتظر نزول ورقة الإضافة حتى تُرى العملة
    const t = window.setTimeout(() => drop.current(), 420);
    return () => window.clearTimeout(t);
  }, [of, drops]);

  useEffect(() => {
    const el = canvas.current;
    const host = el?.parentElement;
    const g = el?.getContext("2d");
    if (!el || !host || !g) return;
    const still = calm || reducedMotion();
    const s = makeSurface(COLS);
    const coins: Coin[] = [];
    let w = 0, h = 0, frame = 0, timer = 0, last = 0, clock = 0;
    let shown = still, visible = true;
    let lv = want.current.level, warn = want.current.over ? 1 : 0;
    let rgb = "229 169 92", bad = "248 113 113", crest = "255 226 180";
    // مظهر بماء عميق (--sea-1..3) يرسم جسمًا واحدًا داكنًا، وغيره يبقى ماءً شفافًا بلونه
    let sea: string[] | null = null;
    const rnd = (n: number) => { const v = Math.sin(n * 91.7) * 4375.5; return v - Math.floor(v); };
    const motes = alive ? Array.from({ length: 16 }, (_, i) => ({ x: rnd(i + 1), y: rnd(i + 40), r: 1 + rnd(i + 80) * 1.7, p: rnd(i + 120) * 6, green: i % 5 === 0 })) : [];
    const bubbles = alive ? Array.from({ length: 13 }, (_, i) => ({ x: rnd(i + 7), y: rnd(i + 61), r: 1.4 + rnd(i + 33) * 2.6, up: 0.05 + rnd(i + 99) * 0.07 })) : [];
    const spray: { x: number; y: number; vx: number; vy: number }[] = [];

    const colors = () => {
      const c = getComputedStyle(el);
      rgb = c.getPropertyValue("--water").trim() || rgb;
      bad = c.getPropertyValue("--water-warn").trim() || bad;
      crest = c.getPropertyValue("--water-crest").trim() || crest;
      const deep = [1, 2, 3].map((n) => c.getPropertyValue(`--sea-${n}`).trim());
      sea = deep.every(Boolean) ? deep : null;
    };
    const wave = (i: number) => (still ? 0 : Math.sin(clock * 0.9 + i * 0.21) * 1.5 + Math.sin(clock * 0.55 - i * 0.13) * 1.2);
    const topAt = (i: number, lag = 0) => h * (1 - lv) + s.y[i] * (1 - lag) + (lag ? Math.sin(clock * 0.7 + i * 0.17 + 2) * (still ? 0 : 2) - 4 : wave(i));

    const line = (lag: number) => {
      g.beginPath();
      g.moveTo(0, topAt(0, lag));
      const dx = w / (COLS - 1);
      for (let i = 1; i < COLS; i++) {
        const x = (i - 0.5) * dx;
        g.quadraticCurveTo((i - 1) * dx, topAt(i - 1, lag), x, (topAt(i - 1, lag) + topAt(i, lag)) / 2);
      }
      g.lineTo(w, topAt(COLS - 1, lag));
    };
    const depth = (tones: string[], a: number) => {
      if (a <= 0.01) return;
      const fill = g.createLinearGradient(0, h * (1 - lv) - 10, 0, h);
      fill.addColorStop(0, `rgb(${tones[0]} / 0.74)`);
      fill.addColorStop(0.6, `rgb(${tones[1]} / 0.88)`);
      fill.addColorStop(1, `rgb(${tones[2]} / 0.98)`);
      g.globalAlpha = a;
      line(0);
      g.lineTo(w, h);
      g.lineTo(0, h);
      g.closePath();
      g.fillStyle = fill;
      g.fill();
      g.globalAlpha = 1;
    };
    const body = (tone: string, a: number) => {
      if (a <= 0.01) return;
      g.globalAlpha = a;
      const top = h * (1 - lv);
      for (const lag of [0.6, 0]) {
        const fill = g.createLinearGradient(0, top - 6, 0, h);
        fill.addColorStop(0, `rgb(${tone} / ${lag ? 0.16 : 0.34})`);
        fill.addColorStop(1, `rgb(${tone} / ${lag ? 0.04 : 0.09})`);
        line(lag);
        g.lineTo(w, h);
        g.lineTo(0, h);
        g.closePath();
        g.fillStyle = fill;
        g.fill();
      }
      g.globalAlpha = 1;
    };
    const paintCoin = (c: Coin) => {
      const r = 11, k = Math.max(0.12, Math.abs(Math.cos(c.spin)));
      g.save();
      g.globalAlpha = 1 - c.wet;
      g.translate(c.x * w, c.y);
      g.scale(k, 1);
      const gold = g.createLinearGradient(-r, -r, r, r);
      gold.addColorStop(0, "#ffe2b0");
      gold.addColorStop(0.5, "#e5a95c");
      gold.addColorStop(1, "#9a6526");
      g.fillStyle = gold;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgb(90 52 12 / 0.55)";
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(0, 0, r - 3.2, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    };
    const surfaceAt = (x: number) => {
      const f = Math.max(0, Math.min(COLS - 1, (x / w) * (COLS - 1)));
      const i = Math.floor(f);
      const j = Math.min(COLS - 1, i + 1);
      return topAt(i) * (1 - f + i) + topAt(j) * (f - i);
    };
    const swim = () => {
      const top = h * (1 - lv) + 10;
      const deep = h - top;
      if (deep < 16) return;
      for (const m of motes) {
        const x = ((m.x * w + clock * 5) % (w + 12)) - 6;
        const y = top + 6 + m.y * (deep - 10) + Math.sin(clock * 0.6 + m.p) * 5;
        const a = 0.35 + 0.35 * Math.sin(clock * 1.5 + m.p);
        const tone = m.green ? "52 211 153" : crest;
        for (const [k, o] of [[2.8, 0.3], [1, 0.9]]) {
          g.fillStyle = `rgb(${tone} / ${Math.max(0, a * o)})`;
          g.beginPath();
          g.arc(x, y, m.r * k, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.lineWidth = 1;
      for (const b of bubbles) {
        const up = (b.y + clock * b.up) % 1;
        g.strokeStyle = `rgb(255 255 255 / ${0.4 * Math.min(1, (1 - up) * 5)})`;
        g.beginPath();
        g.arc(b.x * w + Math.sin(clock * 2 + b.x * 9) * 2, h - up * deep, b.r, 0, Math.PI * 2);
        g.stroke();
      }
    };
    const paintBoat = () => {
      const x = w - 40;
      g.save();
      g.translate(x, surfaceAt(x) + 1);
      g.rotate(Math.atan2(surfaceAt(x + 16) - surfaceAt(x - 16), 32));
      g.fillStyle = "#f3ede2";
      g.beginPath();
      g.moveTo(-26, -5);
      g.lineTo(27, -6);
      g.quadraticCurveTo(21, 7, 9, 8);
      g.lineTo(-14, 8);
      g.quadraticCurveTo(-23, 5, -26, -5);
      g.fill();
      g.fillRect(-1, -45, 2, 41);
      g.fillStyle = "#ff7e5f";
      g.beginPath();
      g.moveTo(3, -44);
      g.quadraticCurveTo(22, -28, 24, -9);
      g.lineTo(4, -9);
      g.fill();
      g.fillStyle = "#e6eefa";
      g.beginPath();
      g.moveTo(-2, -39);
      g.lineTo(-2, -10);
      g.lineTo(-18, -10);
      g.fill();
      g.fillStyle = "#ffd9a0";
      g.shadowColor = "#e5a95c";
      g.shadowBlur = 12;
      g.beginPath();
      g.arc(-20, -12, 2.5, 0, Math.PI * 2);
      g.fill();
      g.restore();
    };
    const carry = () => {
      const node = rider?.current;
      if (!node) return;
      const y = surfaceAt(w / 2);
      const air = y > h * 0.62;
      const tilt = Math.atan2(surfaceAt(w / 2 + 60) - surfaceAt(w / 2 - 60), 120) * 0.6;
      node.dataset.air = air ? "1" : "0";
      node.style.transform = `translate3d(-50%, ${(air ? y - node.offsetHeight - 8 : y + 12).toFixed(1)}px, 0) rotate(${tilt.toFixed(4)}rad)`;
    };
    const paint = () => {
      if (!w || !h) return;
      g.clearRect(0, 0, w, h);
      for (const c of coins) paintCoin(c);
      if (boat) paintBoat();
      if (sea) {
        depth(sea, 1 - warn);
        depth([bad, "127 29 29", sea[2]], warn);
      } else {
        body(rgb, 1 - warn);
        body(bad, warn);
      }
      if (alive) swim();
      line(0);
      g.strokeStyle = `rgb(${warn > 0.5 ? bad : crest} / ${sea ? 0.85 : 0.6})`;
      g.lineWidth = sea ? 2 : 1.25;
      g.stroke();
      g.fillStyle = "rgb(255 255 255 / 0.65)";
      for (const d of spray) {
        g.beginPath();
        g.arc(d.x, d.y, 1.8, 0, Math.PI * 2);
        g.fill();
      }
      carry();
    };
    const step = () => {
      stepSurface(s);
      for (let i = coins.length - 1; i >= 0; i--) {
        const c = coins[i];
        const surface = h * (1 - lv);
        const under = c.y > surface;
        c.vy = under ? c.vy * 0.86 + 0.09 : c.vy + 0.42;
        const before = c.y;
        c.y += c.vy;
        c.spin += under ? 0.05 : 0.2;
        if (before <= surface && c.y > surface) {
          splash(s, c.x, 7, 2.4);
          for (let k = 0; k < 8; k++) spray.push({ x: c.x * w, y: surface, vx: (Math.random() - 0.5) * 3, vy: -1.5 - Math.random() * 2 });
        }
        if (under) c.wet += 0.018;
        if (c.wet >= 1 || c.y > h + 14) coins.splice(i, 1);
      }
      for (let i = spray.length - 1; i >= 0; i--) {
        const d = spray[i];
        d.vy += 0.18;
        d.x += d.vx;
        d.y += d.vy;
        if (d.vy > 0 && d.y > h * (1 - lv)) spray.splice(i, 1);
      }
    };
    const busy = () => coins.length > 0 || spray.length > 0 || !isStill(s) || Math.abs(want.current.level - lv) > 0.002 || Math.abs((want.current.over ? 1 : 0) - warn) > 0.02;
    const stop = () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      frame = timer = 0;
    };
    const tick = (t: number) => {
      frame = 0;
      // نفس السرعة على شاشات 60 و120، وفي الإيقاع الهادئ
      const steps = last ? Math.max(1, Math.min(4, Math.round((t - last) / 16.7))) : 1;
      const dt = last ? Math.min(t - last, 400) : 16.7;
      clock += last ? Math.min(dt, 64) / 1000 : 0;
      last = t;
      // الارتفاع واللون يتبعان الوقت لا عدد الإطارات، فلا يتأخران على جوال بطيء
      lv += (want.current.level - lv) * (1 - 0.92 ** (dt / 16.7));
      warn += ((want.current.over ? 1 : 0) - warn) * (1 - 0.86 ** (dt / 16.7));
      for (let i = 0; i < steps; i++) step();
      paint();
      next();
    };
    const next = () => {
      if (frame || timer || still || !shown || !visible) return;
      if (busy()) frame = requestAnimationFrame(tick);
      else timer = window.setTimeout(() => { timer = 0; frame = requestAnimationFrame(tick); }, boat ? SCENE_MS : IDLE_MS);
    };
    const start = () => {
      if (still) {
        lv = want.current.level;
        warn = want.current.over ? 1 : 0;
        return paint();
      }
      if (timer) { window.clearTimeout(timer); timer = 0; }
      next();
    };
    wake.current = start;
    drop.current = () => {
      if (still || !shown || !visible) return;
      coins.push({ x: 0.3 + Math.random() * 0.4, y: -12, vy: 0.6, spin: Math.random() * 3, wet: 0 });
      start();
    };

    const fit = () => {
      const r = host.getBoundingClientRect();
      // أبعاد التخطيط لا أبعاد ما بعد الدوران والتصغير
      w = host.clientWidth || r.width;
      h = host.clientHeight || r.height;
      const d = Math.min(window.devicePixelRatio || 1, 2);
      el.width = Math.round(w * d);
      el.height = Math.round(h * d);
      g.setTransform(d, 0, 0, d, 0, 0);
      paint();
    };
    let lastX = -1;
    const touch = (e: PointerEvent, force: number) => {
      if (still) return;
      const r = host.getBoundingClientRect();
      if (!r.width) return;
      splash(s, (e.clientX - r.left) / r.width, force);
      start();
    };
    const onDown = (e: PointerEvent) => { lastX = e.clientX; touch(e, 5.5); };
    const onMove = (e: PointerEvent) => {
      if (Math.abs(e.clientX - lastX) < 14) return;
      lastX = e.clientX;
      touch(e, e.pointerType === "mouse" ? 0.9 : 2);
    };
    const onHide = () => {
      visible = !document.hidden;
      last = 0;
      if (visible) start();
      else stop();
    };
    colors();
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    const io = new IntersectionObserver((all) => {
      // على جوال بطيء تصل عدة قراءات معًا، والأخيرة هي الصحيحة
      shown = all[all.length - 1].isIntersecting;
      last = 0;
      if (shown) start();
      else stop();
    });
    io.observe(el);
    const mo = new MutationObserver(() => { colors(); paint(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-sky"] });
    host.addEventListener("pointerdown", onDown, { passive: true });
    host.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", onHide);
    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      mo.disconnect();
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", onHide);
      wake.current = drop.current = () => undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- شكل المشهد ثابت لكل مكان
  }, []);

  return <canvas ref={canvas} aria-hidden className={cx("tank", className)} />;
}
