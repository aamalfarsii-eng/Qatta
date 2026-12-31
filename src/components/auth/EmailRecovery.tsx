"use client";

import { claimGift } from "@/lib/points";
import { useEffect, useRef, useState } from "react";
import type { Profile } from "@/types/budget";
import { looksLikeEmail, type EmailRecovery } from "@/lib/emailRecovery";
import { OTP_LENGTH, RESEND_SECONDS, cleanCode, clock } from "@/lib/otp";
import { dropPending, readPending, savePending } from "@/lib/pendingCode";
import { formatPhoneDisplay } from "@/lib/phone";
import { MIN_PASSWORD_LENGTH } from "@/lib/storage";
import { Button, Field, TextInput } from "../ui";

function useResend() {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(0);
  const wait = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (!wait) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [wait]);
  return { wait, sent: () => { const t = Date.now(); setNow(t); setUntil(t + RESEND_SECONDS * 1000); } };
}

function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <Field label="رمز التحقق">
      <TextInput ref={ref} value={value} onChange={(e) => onChange(cleanCode(e.target.value))} inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={OTP_LENGTH + 4} placeholder="••••••" className="text-center text-2xl font-bold tracking-[0.5em]" />
    </Field>
  );
}

function Resend({ wait, busy, onSend }: { wait: number; busy: boolean; onSend: () => void }) {
  return wait ? (
    <span className="text-xs text-ink-500">إعادة الإرسال بعد {clock(wait)}</span>
  ) : (
    <button type="button" disabled={busy} className="min-h-11 text-xs font-semibold text-teal-700 disabled:opacity-50" onClick={onSend}>أعد إرسال الرمز</button>
  );
}

const ErrorLine = ({ text }: { text: string | null }) => (text ? <p role="alert" className="text-sm font-semibold text-over-600">{text}</p> : null);

/** شاشة الدخول: رمز إلى بريد الاستعادة ثم رمز سري جديد. الرد لا يكشف هل للرقم حساب */
export function EmailReset({ recovery, phone, signIn, onSignedIn }: { recovery: EmailRecovery; phone: string; signIn: (phone: string, pin: string) => Promise<Profile>; onSignedIn: (p: Profile) => void }) {
  const [sentTo, setSentTo] = useState<string | null>(() => { const to = readPending("email-reset"); return !phone || phone === to ? to : null; });
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resend = useResend();

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر إكمال الطلب. حاول مرة ثانية.");
    } finally {
      setBusy(false);
    }
  };
  const send = (to: string) => run(async () => {
    await recovery.resetStart(to);
    resend.sent();
    setCode("");
    setSentTo(to);
    savePending("email-reset", to);
  });

  if (!sentTo)
    return (
      <div className="space-y-2">
        <p>إذا أضفت بريد استعادة من «حسابي» قبل، نرسل إليه رمزًا تختار بعده رمزًا سريًا جديدًا.</p>
        <Button type="button" variant="secondary" className="w-full" disabled={busy || !phone} onClick={() => void send(phone)}>{busy ? "لحظة…" : "أرسل رمزًا إلى بريدي"}</Button>
        {!phone && <p className="text-xs text-ink-500">اكتب رقم جوالك في الأعلى أولًا.</p>}
        <ErrorLine text={error} />
      </div>
    );

  return (
    <div className="space-y-3" onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault(); }}>
      <p role="status">إذا كان للرقم <bdi dir="ltr" className="font-semibold">{formatPhoneDisplay(sentTo)}</bdi> بريد استعادة، يصله رمز خلال دقيقة. تفقّد الرسائل غير المرغوبة أيضًا.</p>
      <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} />
      <Field label="الرمز السري الجديد" hint={`${MIN_PASSWORD_LENGTH} خانات أو أكثر — احفظه`}>
        <TextInput type="password" value={pin} onChange={(e) => { setPin(e.target.value); setError(null); }} autoComplete="new-password" dir="ltr" className="text-left" />
      </Field>
      <ErrorLine text={error} />
      <Button type="button" className="w-full" disabled={busy || code.length !== OTP_LENGTH || pin.length < MIN_PASSWORD_LENGTH} onClick={() => void run(async () => {
        await recovery.resetFinish(sentTo, code, pin);
        dropPending("email-reset");
        onSignedIn(await signIn(sentTo, pin));
      })}>{busy ? "لحظة…" : "حفظ الرمز والدخول"}</Button>
      <div className="flex items-center justify-between">
        <button type="button" className="min-h-11 text-xs font-semibold text-teal-700" onClick={() => { dropPending("email-reset"); setSentTo(null); setError(null); }}>غيّر الرقم</button>
        <Resend wait={resend.wait} busy={busy} onSend={() => void send(sentTo)} />
      </div>
    </div>
  );
}

/** «حسابي»: إضافة بريد الاستعادة أو تغييره أو إزالته. كلها تطلب الرمز السري الحالي */
export function RecoveryEmail({ recovery, owner }: { recovery: EmailRecovery; owner: string }) {
  const [current, setCurrent] = useState<string | null | undefined>(undefined);
  const [ready, setReady] = useState<boolean | null>(null);
  const [step, setStep] = useState<"view" | "edit" | "code" | "remove">(() => (readPending("email-add", owner) ? "code" : "view"));
  const [email, setEmail] = useState(() => readPending("email-add", owner) ?? "");
  const [pin, setPin] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resend = useResend();
  useEffect(() => {
    let live = true;
    void recovery.ready().then((r) => { if (live) setReady(r); });
    recovery.current().then((e) => { if (live) { setCurrent(e); if (!e) setStep((s) => (s === "code" ? s : "edit")); } }, (e: Error) => { if (live) { setCurrent(null); setError(e.message); } });
    return () => { live = false; };
  }, [recovery]);

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر إكمال الطلب. حاول مرة ثانية.");
    } finally {
      setBusy(false);
    }
  };
  const go = (to: typeof step) => { setStep(to); setError(null); setPin(""); setCode(""); };
  const send = () => run(async () => {
    if (!looksLikeEmail(email)) throw new Error("البريد غير صحيح. مثال: name@example.com");
    if (!pin) throw new Error("اكتب رمزك السري الحالي");
    await recovery.start(email, pin);
    resend.sent();
    setCode("");
    setStep("code");
    savePending("email-add", email.trim(), owner);
  });

  if (current === undefined || ready === null) return <p className="text-sm text-ink-500">لحظة…</p>;
  if (!ready)
    return (
      <div className="space-y-3 text-sm leading-relaxed">
        {current && <p className="rounded-xl bg-save-50 px-3 py-3 font-semibold text-save-600">بريد الاستعادة: <bdi dir="ltr" className="break-all">{current}</bdi></p>}
        <p role="status">خدمة البريد غير متاحة الآن. حاول بعد قليل.</p>
        <Button variant="secondary" className="w-full" onClick={() => { setReady(null); void recovery.ready().then(setReady); }}>حاول مرة ثانية</Button>
      </div>
    );
  const pinField = (
    <Field label="الرمز السري الحالي">
      <TextInput type="password" value={pin} onChange={(e) => { setPin(e.target.value); setError(null); }} autoComplete="current-password" dir="ltr" className="text-left" />
    </Field>
  );
  if (step === "view" && !current) return <ErrorLine text={error} />;
  if (step === "view")
    return (
      <div className="space-y-3">
        <p className="rounded-xl bg-save-50 px-3 py-3 text-sm font-semibold text-save-600">بريد الاستعادة: <bdi dir="ltr" className="break-all">{current}</bdi></p>
        <p className="text-sm leading-relaxed text-ink-700">إذا نسيت الرمز السري، اطلب رمزًا إلى هذا البريد من شاشة الدخول.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => { setEmail(""); go("edit"); }}>تغيير البريد</Button>
          <Button variant="danger" onClick={() => go("remove")}>إزالة البريد</Button>
        </div>
      </div>
    );
  if (step === "remove")
    return (
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await recovery.remove(pin); setCurrent(null); setEmail(""); go("edit"); }); }}>
        <p className="text-sm leading-relaxed text-ink-700">بعد الإزالة لا تقدر تستعيد رمزك السري بالبريد.</p>
        {pinField}
        <ErrorLine text={error} />
        <Button type="submit" variant="danger" className="w-full" disabled={busy || !pin}>{busy ? "لحظة…" : "إزالة البريد"}</Button>
        <button type="button" className="min-h-11 w-full text-sm font-semibold text-teal-700" onClick={() => go("view")}>إلغاء</button>
      </form>
    );
  if (step === "code")
    return (
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await recovery.confirm(code); void claimGift(); dropPending("email-add"); setCurrent(email.trim().toLowerCase()); go("view"); }); }}>
        <p className="text-sm text-ink-700">أرسلنا رمزًا إلى <bdi dir="ltr" className="break-all font-semibold">{email.trim()}</bdi>. تفقّد الرسائل غير المرغوبة أيضًا.</p>
        <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} />
        <ErrorLine text={error} />
        <Button type="submit" className="w-full" disabled={busy || code.length !== OTP_LENGTH}>{busy ? "لحظة…" : "تأكيد البريد"}</Button>
        <div className="flex items-center justify-between">
          <button type="button" className="min-h-11 text-xs font-semibold text-teal-700" onClick={() => { dropPending("email-add"); go("edit"); }}>تغيير البريد</button>
          <Resend wait={resend.wait} busy={busy} onSend={() => { if (pin) void send(); else { go("edit"); setError("اكتب رمزك السري لنرسل رمزًا جديدًا"); } }} />
        </div>
      </form>
    );
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <p className="text-sm leading-relaxed text-ink-700">أضف بريدك لتستعيد الرمز السري إذا نسيته. نستخدمه للاستعادة فقط، ولا يراه أحد غيرك.</p>
      <Field label="بريدك الإلكتروني">
        <TextInput type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} autoComplete="email" inputMode="email" dir="ltr" placeholder="name@example.com" className="text-left" />
      </Field>
      {pinField}
      <ErrorLine text={error} />
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "لحظة…" : "أرسل رمز التحقق"}</Button>
      {current && <button type="button" className="min-h-11 w-full text-sm font-semibold text-teal-700" onClick={() => go("view")}>إلغاء</button>}
    </form>
  );
}
