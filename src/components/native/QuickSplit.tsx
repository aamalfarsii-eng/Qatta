"use client";

// «قطة سريعة»: هز الجوال (في المتصفح بعد تفعيله من النافذة نفسها) أو اختصار الأيقونة يفتح حاسبة قسمة فورية،
// بدون حدث ولا حساب: المبلغ، كم شخص، إكرامية، وترسل النتيجة واتساب.

import { useEffect, useMemo, useRef, useState } from "react";
import { Sheet, Toggle, cx } from "../ui";
import { Icon } from "../Icon";
import { celebrate, haptic, useCountUp } from "../motion";
import { quickSplit } from "@/lib/quickSplit";
import { formatAmount, parseAmountInput } from "@/lib/format";
import { whatsappLink } from "@/lib/whatsapp";
import { isNative } from "@/lib/native";
import { t } from "@/lib/i18n";
import { allowShake, asksForShake, canShake, onIos, saveShake, shakeWanted } from "@/lib/shake";

export const QUICK_SPLIT_EVENT = "hasba:quicksplit";
const TIPS = [0, 10, 15];
const MAX_PEOPLE = 40;

/** هزة قوية متكررة: ثلاث قمم تسارع خلال أقل من ثانية */
function useShake(onShake: () => void, enabled: boolean) {
  const cb = useRef(onShake);
  cb.current = onShake;
  useEffect(() => {
    if (!enabled || typeof window === "undefined" || !("DeviceMotionEvent" in window)) return;
    let peaks: number[] = [];
    let cool = 0;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.acceleration ?? e.accelerationIncludingGravity;
      if (!a) return;
      const g = e.acceleration ? 0 : 9.8;
      const m = Math.abs(Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0) - g);
      const now = Date.now();
      if (now < cool || m < 18) return;
      peaks = [...peaks.filter((p) => now - p < 900), now];
      if (peaks.length >= 3) {
        peaks = [];
        cool = now + 2500;
        cb.current();
      }
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [enabled]);
}

export function QuickSplit() {
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState("");
  const [people, setPeople] = useState(2);
  const [tip, setTip] = useState(0);
  const [roundUp, setRoundUp] = useState(false);

  // الهز: يعمل وحده داخل التطبيق، وفي المتصفح لمن فعّله
  const [shake, setShake] = useState(false);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    if (isNative()) return setShake(true);
    if (!canShake() || !shakeWanted()) return;
    if (!asksForShake()) return setShake(true);
    const renew = () => void allowShake().then(setShake);
    window.addEventListener("click", renew, { once: true, capture: true });
    return () => window.removeEventListener("click", renew, { capture: true });
  }, []);
  const toggleShake = async (on: boolean) => {
    const ok = on && (await allowShake());
    setRefused(on && !ok);
    setShake(ok);
    saveShake(ok);
  };

  const show = () => {
    haptic("success");
    setOpen(true);
  };
  useShake(() => {
    // ما نفتحها فوق نافذة ثانية مفتوحة أو وقت الكتابة
    if (open || document.querySelector('[role="dialog"]') || document.activeElement?.matches("input, textarea")) return;
    show();
  }, shake);

  useEffect(() => {
    const onEvent = () => show();
    window.addEventListener(QUICK_SPLIT_EVENT, onEvent);
    const q = new URLSearchParams(window.location.search);
    if (q.get("quick") === "split") {
      q.delete("quick");
      const rest = q.toString();
      history.replaceState(history.state, "", window.location.pathname + (rest ? "?" + rest : "") + window.location.hash);
      show();
    }
    return () => window.removeEventListener(QUICK_SPLIT_EVENT, onEvent);
  }, []);

  const total = parseAmountInput(raw) ?? 0;
  const r = useMemo(() => quickSplit(total, people, tip, roundUp), [total, people, tip, roundUp]);
  const [each] = useCountUp(r?.each ?? 0, 450);
  const lastPeople = useRef(people);
  useEffect(() => {
    if (people !== lastPeople.current) haptic("tap");
    lastPeople.current = people;
  }, [people]);

  const send = () => {
    if (!r) return;
    const lines = [
      t("🧮 قطة سريعة من حسبة"),
      t("المجموع: {v} ريال", { v: formatAmount(r.grand) }),
      ...(tip ? [t("شامل إكرامية {p}٪", { p: tip })] : []),
      t("عددنا: {n}", { n: people }),
      t("على كل واحد: {v} ريال", { v: formatAmount(r.each) }),
    ];
    celebrate();
    window.open(whatsappLink(lines.join("\n")), "_blank");
  };

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={t("قطة سريعة")}>
      <div className="space-y-5">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-ink-700">{t("المبلغ")}</span>
          <input
            inputMode="decimal"
            autoComplete="off"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder="0"
            className="num w-full rounded-2xl border border-sand-200 bg-surface px-4 py-3 text-center text-3xl font-bold text-ink-900 outline-none focus:border-teal-600"
          />
        </label>

        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-ink-700">{t("كم شخص؟")}</span>
          <div className="flex items-center gap-3">
            <button type="button" aria-label={t("أقل")} disabled={people <= 1} onClick={() => setPeople((n) => Math.max(1, n - 1))} className="press grid size-11 place-items-center rounded-full bg-sand-100 text-xl font-bold disabled:opacity-40">
              −
            </button>
            <span key={people} className="num pop-in w-8 text-center text-2xl font-bold">{people}</span>
            <button type="button" aria-label={t("أكثر")} disabled={people >= MAX_PEOPLE} onClick={() => setPeople((n) => Math.min(MAX_PEOPLE, n + 1))} className="press grid size-11 place-items-center rounded-full bg-teal-700 text-xl font-bold text-white disabled:opacity-40">
              +
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-ink-700">{t("إكرامية")}</span>
          {TIPS.map((p) => (
            <button key={p} type="button" onClick={() => setTip(p)} aria-pressed={tip === p} className={cx("press min-h-11 rounded-full px-4 text-sm font-semibold", tip === p ? "bg-teal-700 text-white" : "bg-sand-100 text-ink-800")}>
              {p ? `${p}٪` : t("بدون")}
            </button>
          ))}
          <button type="button" onClick={() => setRoundUp((v) => !v)} aria-pressed={roundUp} className={cx("press ms-auto min-h-11 rounded-full px-4 text-sm font-semibold", roundUp ? "bg-saffron-100 text-saffron-800" : "bg-sand-100 text-ink-800")}>
            {t("قرّب للريال")}
          </button>
        </div>

        <div className="hero-bg overflow-hidden rounded-[24px] p-5 text-center text-white">
          <p className="text-sm text-teal-100">{t("على كل واحد")}</p>
          <p className="num font-display text-5xl font-bold">{r ? formatAmount(each) : "—"}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2" aria-hidden>
            {Array.from({ length: Math.min(people, 12) }, (_, k) => (
              <span key={`${people}-${k}`} className="qs-person grid size-9 place-items-center rounded-full bg-white/15" style={{ animationDelay: `${k * 45}ms` }}>
                <Icon name="user" size={16} />
              </span>
            ))}
            {people > 12 && <span className="grid h-9 place-items-center px-1 text-sm text-teal-100">+{people - 12}</span>}
          </div>
          {r && r.surplus > 0 && <p className="mt-3 text-xs text-teal-100">{t("يزيد {v} بسبب التقريب", { v: formatAmount(r.surplus) })}</p>}
        </div>

        <button type="button" disabled={!r} onClick={send} className="press flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#1f9d55] font-bold text-white disabled:opacity-40">
          <Icon name="chat" size={18} />
          {t("أرسلها في واتساب")}
        </button>
        {!isNative() && open && canShake() && (
          <div className="rounded-2xl border border-sand-200 px-4 py-3">
            <Toggle checked={shake} onChange={(v) => void toggleShake(v)} label={t("افتحها بهز الجوال")} hint={onIos() ? t("الآيفون يسألك عن الإذن، اختر «سماح».") : undefined} />
            {refused && <p role="alert" className="mt-2 text-xs text-over-600">{t("ما وصلنا إذن الحركة. اقفل حسبة وافتحها من جديد، ثم فعّلها واختر «سماح».")}</p>}
          </div>
        )}
        {isNative() && <p className="text-center text-xs text-ink-500">{t("تلميح: هز الجوال في أي وقت يفتح القطة السريعة")}</p>}
      </div>
    </Sheet>
  );
}
