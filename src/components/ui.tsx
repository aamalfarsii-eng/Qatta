"use client";
import { tell } from "@/lib/dialog";

// مكونات واجهة أساسية مشتركة

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { formatMoney, hijriLabel } from "@/lib/format";
import { evalAmountExpr, isAmountExpr, readAmount } from "@/lib/amountExpr";
import { Icon, IconChip } from "./Icon";
import { haptic, useCountUp } from "./motion";

export function cx(...xs: (string | false | null | undefined)[]): string {
  return xs.filter(Boolean).join(" ");
}

export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx("frame rounded-[22px]", className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionTitle({ children, action, hint }: { children: ReactNode; action?: ReactNode; hint?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <h2 className="sec-dot font-display text-lg font-bold leading-snug text-teal-900">{children}</h2>
        {hint && <p className="mt-0.5 text-xs text-ink-500">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

type Variant = "primary" | "secondary" | "ghost" | "danger" | "accent";

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...rest
}: React.ComponentProps<"button"> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  const v: Record<Variant, string> = {
    primary:
      "btn-primary hover:brightness-110",
    secondary: "bg-surface/70 text-teal-900 shadow-[inset_0_0_0_1px_rgb(29_128_119/0.18),inset_0_1px_0_rgb(255_255_255/0.9)] hover:bg-surface",
    ghost: "text-ink-700 hover:bg-surface/60",
    danger: "bg-over-50/90 text-over-600 shadow-[inset_0_0_0_1px_rgb(194_65_45/0.15)] hover:bg-[#fbe2dc]",
    accent: "fab-core hover:brightness-105",
  };
  const s = { sm: "h-8 px-3 text-xs", md: "h-10 px-4 text-sm", lg: "h-12 px-5 text-base" }[size];
  return (
    <button
      className={cx(
        "press inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[14px] font-semibold disabled:cursor-not-allowed disabled:opacity-50",
        v[variant],
        s,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** حقل بعنوان. group: لمجموعات الأزرار (لا نستخدم <label> حتى لا يُفعّل الزر الأول عند الضغط على العنوان) */
export function Field({ label, hint, error, errorId, children, className, group = false }: { label: string; hint?: ReactNode; /** خطأ الحقل: يحل محل التلميح باللون الأحمر */ error?: ReactNode; errorId?: string; children: ReactNode; className?: string; group?: boolean }) {
  const body = (
    <>
      <span className="mb-1 block text-xs font-semibold text-ink-700">{label}</span>
      {children}
      {error ? (
        <span id={errorId} role="alert" className="shake mt-1 block text-xs font-semibold text-over-600">{error}</span>
      ) : (
        hint && <span className="mt-1 block text-xs text-ink-500">{hint}</span>
      )}
    </>
  );
  return group ? (
    <div role="group" aria-label={label} className={cx("block", className)}>
      {body}
    </div>
  ) : (
    <label className={cx("block", className)}>{body}</label>
  );
}

export const inputCls =
  "h-11 w-full rounded-xl border border-sand-200 aria-[invalid=true]:border-over-600 bg-sand-50 px-3 text-sm text-ink-900 outline-none transition placeholder:text-ink-500/60 focus:border-teal-600 focus:bg-surface focus:ring-2 focus:ring-teal-100";

/** حذف من القائمة مباشرة. يسبقه تأكيد في المكان الذي يستخدمه */
export function DeleteIcon({ name, onClick, className }: { name: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" aria-label={`حذف ${name}`} onClick={onClick} className={cx("press grid h-11 w-10 shrink-0 place-items-center rounded-full text-ink-500 hover:bg-over-600/10 hover:text-over-600", className)}>
      <Icon name="trash" size={18} />
    </button>
  );
}

export function TextInput(props: React.ComponentProps<"input">) {
  const input = <input {...props} className={cx(inputCls, props.className)} />;
  if (props.type !== "date") return input;
  // التاريخ الهجري الموافق تحت حقل التاريخ (منتقي التاريخ في الجوال ميلادي فقط)
  const h = hijriLabel(typeof props.value === "string" ? props.value : "");
  return (
    <>
      {input}
      {h && <span className="hijri mt-1 block text-xs text-ink-500">{"الموافق " + h}</span>}
    </>
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(inputCls, "pe-8", props.className)} />;
}

/**
 * حقل مبلغ: يقبل الأرقام العربية والفواصل، ويحفظ عند مغادرة الحقل أو Enter.
 * nullable: يسمح بترك الحقل فارغاً (null) — مفيد للتكلفة الفعلية.
 */
export function AmountInput({
  value,
  onCommit,
  precision = 2,
  nullable = false,
  placeholder,
  className,
  ariaLabel,
  disabled,
}: {
  value: number | null;
  onCommit: (v: number | null) => void;
  nullable?: boolean;
  precision?: number;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(value == null ? "" : String(value));
  const [fx, setFx] = useState<"" | "shake" | "calc-done">("");
  useEffect(() => setText(value == null ? "" : String(value)), [value]);
  const expr = isAmountExpr(text);
  const preview = expr ? evalAmountExpr(text) : null;
  const flash = (k: "shake" | "calc-done") => {
    setFx("");
    requestAnimationFrame(() => setFx(k));
  };
  const commit = () => {
    const parsed = readAmount(text);
    if (parsed == null) {
      if (text.trim()) {
        setText(value == null ? "" : String(value));
        flash("shake");
        haptic("warn");
        void tell(expr ? "العملية غير مكتملة. اكتبها مثل 120+35×2" : "لم يتغير المبلغ. اكتب الآلاف دون فواصل واستخدم النقطة للكسور، مثل 12345 أو 12.345");
        return;
      }
      if (nullable) onCommit(null);
      else {
        setText(value == null ? "" : String(value));
        if (text.trim() === "") onCommit(0);
      }
      return;
    }
    const v = Math.round((parsed + Number.EPSILON) * 10 ** precision) / 10 ** precision;
    if (expr) {
      setText(String(v));
      flash("calc-done");
    }
    if (v !== value) onCommit(v);
  };
  return (
    <span className="calc-wrap block">
      <input
        inputMode={expr ? "text" : "decimal"}
        dir="ltr"
        aria-label={ariaLabel}
        disabled={disabled}
        value={text}
        placeholder={placeholder}
        title="تقدر تكتب عملية حسابية مثل 120+35×2"
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onAnimationEnd={() => setFx("")}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        className={cx(inputCls, "text-left tabular-nums", fx, className)}
      />
      {expr && (
        <span className={cx("calc-chip num", preview == null && "bad")} aria-live="polite">
          {preview == null ? "…" : `= ${preview.toLocaleString("en-US", { maximumFractionDigits: 2 })}`}
        </span>
      )}
    </span>
  );
}

/** مبلغ بعملته. إذا تغيّر بعد الظهور يعدّ إلى القيمة الجديدة ويتوهج (أخضر زيادة، أحمر نقص) */
export function Money({ amount, currency, className, still = false }: { amount: number; currency: string; className?: string; still?: boolean }) {
  const [shown, dir] = useCountUp(amount);
  const v = still ? amount : shown;
  return <span className={cx("num", !still && dir && `num-flash-${dir}`, className)}>{formatMoney(v === amount ? amount : Math.round(v * 100) / 100, currency)}</span>;
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "teal" | "saffron" | "over" | "save"; className?: string }) {
  const t = {
    neutral: "bg-sand-100 text-ink-700",
    teal: "bg-teal-50 text-teal-800",
    saffron: "bg-saffron-100 text-saffron-800",
    over: "bg-over-50 text-over-600",
    save: "bg-save-50 text-save-600",
  }[tone];
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", t, className)}>{children}</span>;
}

/** نافذة منبثقة من الأسفل على الجوال وفي الوسط على الشاشات الكبيرة */
/** المساحة الظاهرة فعلاً من الشاشة (تصغر لما يطلع الكيبورد في الجوال) */
function useVisibleArea(active: boolean) {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    if (!active || typeof window === "undefined") return;
    const vv = window.visualViewport;
    const read = () => setArea(vv ? { top: vv.offsetTop, height: vv.height } : { top: 0, height: window.innerHeight });
    read();
    vv?.addEventListener("resize", read);
    vv?.addEventListener("scroll", read);
    window.addEventListener("resize", read);
    return () => {
      vv?.removeEventListener("resize", read);
      vv?.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, [active]);
  return area;
}

/** التركيز التلقائي على الحقل الأول بس في الكمبيوتر، عشان الكيبورد ما يغطي النافذة أول ما تفتح في الجوال */
export function canAutoFocus(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

/**
 * يحرّك محتوى النافذة بس (مو الصفحة) عشان الحقل يبان كامل ومعه شوي من اللي تحته.
 * scrollIntoView كان يحرّك الصفحة الخلفية بعد، فيطلع الحقل مقصوص تحت الكيبورد.
 */
function revealInside(body: HTMLElement, el: HTMLElement) {
  const b = body.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  // نترك مكان للزر الثابت تحت (لو فيه) ولشوي من الحقل اللي بعده
  const footer = body.querySelector<HTMLElement>("form > .sticky.bottom-0");
  const room = (footer?.offsetHeight ?? 0) + 24;
  const visibleBottom = b.bottom - room;
  if (r.bottom > visibleBottom) body.scrollBy({ top: r.bottom - visibleBottom, behavior: "smooth" });
  else if (r.top < b.top + 8) body.scrollBy({ top: r.top - b.top - 8, behavior: "smooth" });
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  const id = useId();
  // نبقي النافذة لحظة بعد الإغلاق حتى تنزل بنعومة، بآخر محتوى كان ظاهرًا
  const [leaving, setLeaving] = useState(false);
  const last = useRef<ReactNode>(children);
  const wasOpen = useRef(open);
  if (open) last.current = children;
  useEffect(() => {
    if (wasOpen.current && !open) {
      setLeaving(true);
      const t = window.setTimeout(() => setLeaving(false), 220);
      wasOpen.current = open;
      return () => window.clearTimeout(t);
    }
    wasOpen.current = open;
    if (open) setLeaving(false);
  }, [open]);
  // السحب للأسفل من رأس النافذة يغلقها
  const [drag, setDrag] = useState(0);
  const dragFrom = useRef<number | null>(null);
  const area = useVisibleArea(open);
  const bodyRef = useRef<HTMLDivElement>(null);
  // من ينتظر رمزًا يخرج ليقرأه ويرجع، فلمسة خارج النافذة أو سحبة لا تضيّع خطوته. زر الإغلاق يعمل
  const slip = () => { if (!bodyRef.current?.querySelector('[autocomplete="one-time-code"]')) onClose(); };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  // لما يطلع الكيبورد وتصغر المساحة، نخلي الحقل اللي تكتب فيه ظاهر داخل النافذة
  useEffect(() => {
    const el = document.activeElement;
    const body = bodyRef.current;
    if (!body || !(el instanceof HTMLElement) || !body.contains(el)) return;
    const t = window.setTimeout(() => revealInside(body, el), 60);
    return () => window.clearTimeout(t);
  }, [area?.height]);
  if ((!open && !leaving) || typeof document === "undefined") return null;
  // تُعرض فوق الصفحة كلها وفي وسط الجزء الظاهر من الشاشة، فوق الكيبورد إذا كان مفتوح
  const box = area ? { top: area.top, height: area.height } : { top: 0, bottom: 0 };
  const maxH = area ? Math.max(220, area.height - 24) : undefined;
  // والكيبورد مفتوح المساحة ضيقة، فنصغّر رأس النافذة
  const tight = !!area && area.height < 520;
  return createPortal(
    <div className={cx("veil fixed inset-x-0 z-50 flex items-center justify-center bg-teal-950/35 px-3 py-3 sm:px-4", !open && "veil-out pointer-events-none")} style={box} onClick={slip}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className={cx("glass animate-sheet flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] !bg-surface/95 shadow-2xl", !open && "sheet-out")}
        style={{ ...(maxH ? { maxHeight: maxH } : null), ...(drag ? { transform: `translateY(${drag}px)`, transition: "none" } : null) }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="shrink-0 touch-none"
          onPointerDown={(e) => {
            if ((e.target as Element).closest("button")) return;
            dragFrom.current = e.clientY;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (dragFrom.current == null) return;
            setDrag(Math.max(0, e.clientY - dragFrom.current));
          }}
          onPointerUp={() => {
            const d = drag;
            dragFrom.current = null;
            setDrag(0);
            if (d > 90) slip();
          }}
          onPointerCancel={() => {
            dragFrom.current = null;
            setDrag(0);
          }}
        >
        <div className="sheet-grip sm:hidden" aria-hidden />
        <div className={cx("flex shrink-0 items-center justify-between px-5", tight ? "pb-1 pt-2" : "pb-3 pt-3 sm:pt-5")}>
          <h3 id={id} className={cx("font-display font-bold", tight ? "text-lg" : "text-xl")}>{title}</h3>
          <button onClick={onClose} className="press grid h-9 w-9 place-items-center rounded-full bg-sand-100/70 text-ink-500 hover:bg-sand-100" aria-label="إغلاق">
            <Icon name="close" size={16} />
          </button>
        </div>
        </div>
        <div
          ref={bodyRef}
          className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-5 pb-5 pt-1"
          onFocus={(e) => {
            const el = e.target;
            const body = bodyRef.current;
            if (body && el instanceof HTMLElement) window.setTimeout(() => revealInside(body, el), 320);
          }}
        >
          {open ? children : last.current}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function EmptyState({ icon, art, title, children }: { icon?: string; art?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="px-6 pb-8 pt-4 text-center">
      {art ? <div className="mx-auto w-48 max-w-full">{art}</div> : icon ? <div className="mx-auto w-fit"><IconChip e={icon} size={28} className="!size-16" /></div> : null}
      <p className="title-md mt-2 text-teal-900">{title}</p>
      {children && <div className="lede mx-auto mt-1 max-w-xs text-ink-500">{children}</div>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, className }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ start: number; width: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const on = el.querySelector<HTMLElement>('[aria-checked="true"]');
      if (!on) return setThumb(null);
      const rtl = getComputedStyle(el).direction === "rtl";
      const start = rtl ? el.clientWidth - on.offsetLeft - on.offsetWidth : on.offsetLeft;
      setThumb({ start, width: on.offsetWidth });
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [value, options.length]);
  return (
    <div ref={box} className={cx("seg inline-flex rounded-xl bg-sand-100 p-1", className)} role="radiogroup">
      {thumb && <span aria-hidden className="seg-thumb" style={{ insetInlineStart: thumb.start, width: thumb.width }} />}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => {
            if (o.value !== value) haptic("tap");
            onChange(o.value);
          }}
          className={cx(
            "min-h-11 grow rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors duration-300",
            value === o.value ? cx("text-teal-900", !thumb && "bg-surface shadow-sm") : "text-ink-500 hover:text-ink-900",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** كلمات تدل أن الإشعار تنبيه أو فشل، فيأخذ علامة «!» بدل الصح */
const TOAST_BAD = /تعذ|خطأ|فشل|لا يمكن|ما يمكن|ما تقدر|غير متاح|غير مسموح|انتهت|لم ي|تحتاج|يحتاج|مطلوب|أولًا|أولاً/;

/** إشعار مؤقت بسيط */
export function useToast(): [ReactNode, (msg: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    haptic(TOAST_BAD.test(msg) ? "warn" : "success");
    const t = setTimeout(() => setMsg(null), 2200);
    return () => clearTimeout(t);
  }, [msg]);
  // رسائل الفشل تأخذ علامة تنبيه بدل علامة الصح
  const bad = !!msg && TOAST_BAD.test(msg);
  const node = msg ? (
    <div className="pointer-events-none fixed inset-x-0 top-[max(env(safe-area-inset-top),0.75rem)] z-[60] flex justify-center px-4">
      <div role="status" className="glass-dark toast-in relative flex items-center gap-2 rounded-full py-2.5 pe-5 ps-3 text-sm font-semibold text-white">
        {bad ? (
          <span aria-hidden className="pop-in grid h-5 w-5 shrink-0 place-items-center rounded-full bg-saffron-500 text-xs font-bold text-teal-950">!</span>
        ) : (
          <svg className="toast-check shrink-0" width="20" height="20" viewBox="0 0 20 20" aria-hidden>
            <circle cx="10" cy="10" r="9" fill="var(--color-save-600)" />
            <path d="M5.8 10.4l2.7 2.6 5.7-6" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
        {msg}
        <span className="toast-timer" aria-hidden />
      </div>
    </div>
  ) : null;
  return [node, setMsg];
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

/** الكبسولة الزجاجية السفلية بزر دائري مركزي متوهج */
export function Dock({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return (
    <div className={cx("safe-bottom pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-4 pt-8", className)}>
      <button
        onClick={onClick}
        className="press glass dock-in pointer-events-auto flex h-[68px] w-full max-w-sm items-center gap-3 rounded-full ps-2.5 pe-6 text-base font-bold text-ink-900"
      >
        <span className="ambient fab-glow">
          <span className="fab-core grid h-[50px] w-[50px] place-items-center rounded-full text-[28px] font-light leading-none" aria-hidden>
            +
          </span>
        </span>
        <span className="flex-1 text-center">{label}</span>
      </button>
    </div>
  );
}


const AVATAR_TINTS = ["#2b74c4", "#1d8077", "#d0782f", "#7a55c8", "#c2412d", "#23845a", "#9a6644", "#b0447e"];
/** دائرة الحرف الأول من الاسم بلون ثابت لكل اسم */
export function Avatar({ name, size = 36, className }: { name: string; size?: number; className?: string }) {
  const n = name.trim();
  let h = 0;
  for (const ch of n) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  const tint = AVATAR_TINTS[h % AVATAR_TINTS.length];
  const letter = [...n.replace(/^(ال)/, "")][0] ?? "؟";
  return (
    <span
      aria-hidden
      className={cx("avatar inline-grid shrink-0 place-items-center rounded-full font-display font-bold text-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.42, background: `linear-gradient(150deg, color-mix(in srgb, ${tint} 78%, #fff), ${tint})` }}
    >
      {letter}
    </span>
  );
}

/** مفتاح تشغيل وإطفاء بعنوان ووصف */
export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3">
      <span>
        <span className="block text-sm font-semibold text-ink-900">{label}</span>
        {hint && <span className="block text-xs text-ink-500">{hint}</span>}
      </span>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className={cx("relative h-6 w-11 shrink-0 rounded-full transition", checked ? "bg-teal-700" : "bg-sand-300")}>
        <span className={cx("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", checked ? "right-[22px]" : "right-0.5")} />
      </span>
    </label>
  );
}
