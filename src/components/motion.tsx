"use client";

// طبقة الحركة والإشارات التفاعلية: تموّج اللمس، اهتزاز خفيف، عدّاد الأرقام، احتفال بالإنجاز.
// كل شيء يحترم «تقليل الحركة» في إعدادات الجهاز.

import { useEffect, useRef, useState } from "react";
import { haptic as nativeHaptic } from "@/lib/native";

export function reducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** نبضة اهتزاز قصيرة على الجوالات التي تدعمها (أندرويد غالبًا) */
export function haptic(kind: "tap" | "success" | "warn" = "tap") {
  if (reducedMotion()) return;
  // داخل التطبيق: محرك الاهتزاز الأصلي (أنعم وأدق، ويشتغل في الآيفون كمان)
  if (nativeHaptic(kind === "warn" ? "warning" : kind)) return;
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  try {
    navigator.vibrate(kind === "tap" ? 8 : kind === "success" ? [12, 60, 18] : [30, 40, 30]);
  } catch {
    /* بعض المتصفحات ترفض بدون تفاعل */
  }
}

/**
 * يُركّب مرة واحدة في التخطيط: كل عنصر قابل للضغط (.press أو زر رئيسي) يحصل على تموّج
 * من نقطة اللمس، والأزرار الرئيسية تهتز اهتزازة خفيفة.
 */
export function Interactions() {
  // عامل الخدمة: يفتح التطبيق بدون اتصال (الإنتاج فقط، حتى لا يعلق التطوير بكاش قديم)
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const go = () => void navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
  }, []);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const el = (e.target as Element | null)?.closest?.<HTMLElement>(".press, .btn-primary, .nav-add, .fab-core");
      if (!el || el.matches(":disabled") || el.dataset.noRipple != null) return;
      if (el.matches(".btn-primary, .nav-add, .fab-core")) haptic("tap");
      if (reducedMotion()) return;
      const r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 20) return;
      const size = Math.max(r.width, r.height) * 2.2;
      const dot = document.createElement("span");
      dot.className = "ripple";
      dot.style.width = dot.style.height = `${size}px`;
      dot.style.left = `${e.clientX - r.left - size / 2}px`;
      dot.style.top = `${e.clientY - r.top - size / 2}px`;
      const cs = getComputedStyle(el);
      if (cs.position === "static") el.style.position = "relative";
      if (cs.overflow === "visible") el.classList.add("ripple-host");
      el.appendChild(dot);
      dot.addEventListener("animationend", () => dot.remove(), { once: true });
      window.setTimeout(() => dot.remove(), 900);
    };
    document.addEventListener("pointerdown", onDown, { passive: true });
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);
  return null;
}

/** يتحرك الرقم من قيمته السابقة إلى الجديدة. أول ظهور بلا حركة حتى لا تتعب القوائم الطويلة */
export function useCountUp(value: number, ms = 650): [number, "up" | "down" | null] {
  const [shown, setShown] = useState(value);
  const [dir, setDir] = useState<"up" | "down" | null>(null);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value) return;
    if (reducedMotion() || !Number.isFinite(start) || !Number.isFinite(value)) {
      setShown(value);
      return;
    }
    setDir(value > start ? "up" : "down");
    let raf = 0;
    // نبدأ العد من أول إطار: وقت الإطار قد يسبق performance.now() فيطلع الرقم سالب أو ضخم
    let t0 = -1;
    const step = (t: number) => {
      if (t0 < 0) t0 = t;
      const k = Math.max(0, Math.min(1, (t - t0) / ms));
      const e = 1 - Math.pow(1 - k, 3);
      setShown(k >= 1 ? value : start + (value - start) * e);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const clear = window.setTimeout(() => setDir(null), ms + 700);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(clear);
      setShown(value);
    };
  }, [value, ms]);
  return [shown, dir];
}

const CONFETTI = ["var(--color-saffron-500)", "var(--color-teal-600)", "var(--color-save-600)", "var(--tint-c)", "#f0a08e"];

/** احتفال صغير: قصاصات ملونة تنطلق من نقطة (عند إتمام تسوية أو دفعة) */
export function celebrate(x?: number, y?: number) {
  if (typeof document === "undefined") return;
  haptic("success");
  if (reducedMotion()) return;
  const cx = x ?? window.innerWidth / 2;
  const cy = y ?? window.innerHeight * 0.4;
  const layer = document.createElement("div");
  layer.className = "confetti-layer";
  layer.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 26; i++) {
    const p = document.createElement("i");
    const a = (Math.PI * 2 * i) / 26 + Math.random() * 0.4;
    const d = 70 + Math.random() * 110;
    p.style.left = `${cx}px`;
    p.style.top = `${cy}px`;
    p.style.background = CONFETTI[i % CONFETTI.length];
    p.style.setProperty("--dx", `${Math.cos(a) * d}px`);
    p.style.setProperty("--dy", `${Math.sin(a) * d - 60}px`);
    p.style.setProperty("--rot", `${Math.round(Math.random() * 720 - 360)}deg`);
    p.style.animationDelay = `${Math.random() * 80}ms`;
    if (i % 3 === 0) p.style.borderRadius = "999px";
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1400);
}
