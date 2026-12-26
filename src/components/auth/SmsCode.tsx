"use client";

import { useEffect, useRef, useState } from "react";
import type { OtpAuth } from "@/lib/storage";
import type { Profile } from "@/types/budget";
import { earlyPhone } from "@/lib/boot";
import { OTP_LENGTH, OtpError, cleanCode, clock, noteSend, noteSuccess, noteWrong, readLedger, saudiMobile, sendWait, type KeyValue } from "@/lib/otp";
import { formatPhoneDisplay, toLatinDigits } from "@/lib/phone";
import { Button, Field, TextInput } from "../ui";

const store = (): KeyValue | null => (typeof window === "undefined" ? null : window.localStorage);

/**
 * الدخول أو ربط الرقم برمز SMS.
 * login: يرسل الرمز دون إنشاء حساب، وإن لم يكن الرقم مربوطًا يعرض الخيارين بوضوح.
 * link: يربط الرقم بالحساب الحالي حتى يصير الدخول برسالة إلى نفس البيانات.
 * confirm: رمز إلى الرقم المربوط لتأكيد عملية حساسة مثل حذف الحساب.
 */
export function SmsCode({
  otp,
  purpose,
  initialPhone = "",
  onSignedIn,
  onLinked,
  onConfirmed,
  onUsePassword,
  onPhone,
}: {
  otp: OtpAuth;
  purpose: "login" | "link" | "confirm";
  initialPhone?: string;
  onSignedIn?: (p: Profile) => void;
  onLinked?: () => void;
  onConfirmed?: () => void;
  onUsePassword?: () => void;
  /** الرقم المكتوب، ليبقى عند الانتقال إلى الدخول بالرمز السري */
  onPhone?: (raw: string) => void;
}) {
  const [phone, setPhone] = useState(initialPhone.replace(/^\+966/, "0"));
  const [step, setStep] = useState<"phone" | "code" | "no_account">("phone");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: "phone" | "code" | "name" | null; text: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const codeRef = useRef<HTMLInputElement>(null);
  const normalized = saudiMobile(phone);
  const wait = normalized ? sendWait(readLedger(store(), normalized), now) : 0;

  useEffect(() => {
    if (!wait) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [wait]);

  useEffect(() => {
    const typed = earlyPhone();
    if (typed && purpose === "login") setPhone(toLatinDigits(typed));
  }, [purpose]);

  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
  }, [step]);

  const send = async (create = creating) => {
    if (busy) return; // ضغط متكرر لا يرسل رسالة ثانية
    if (!normalized) return setError({ field: "phone", text: "اكتب رقم جوال سعودي يبدأ بـ 05 (10 أرقام)." });
    if (create && !name.trim()) return setError({ field: "name", text: "اكتب اسمك ليظهر للمشاركين." });
    const w = sendWait(readLedger(store(), normalized));
    if (w) return setError({ field: "phone", text: `تقدر تطلب رمزًا جديدًا بعد ${clock(w)}.` });
    setBusy(true);
    setError(null);
    try {
      if (purpose === "link") {
        if (await otp.linkStart(normalized)) {
          // الرقم مربوط ومؤكد أصلاً بهذا الحساب: لا رمز ولا خطوة إدخال
          onLinked?.();
          return;
        }
      } else if (purpose === "confirm") await otp.confirmStart();
      else await otp.send(normalized, create, name);
      noteSend(store(), normalized);
      setNow(Date.now());
      setCode("");
      setStep("code");
    } catch (e) {
      const err = e instanceof OtpError ? e : null;
      if (err?.kind === "no_account" && purpose === "login") setStep("no_account");
      else setError({ field: "phone", text: err?.message ?? "تعذّر إرسال الرمز. حاول مرة ثانية." });
    } finally {
      setBusy(false);
    }
  };

  const verify = async (value = code) => {
    if (busy || !normalized) return;
    if (value.length !== OTP_LENGTH) return setError({ field: "code", text: `الرمز ${OTP_LENGTH} أرقام.` });
    const ledger = readLedger(store(), normalized);
    if (ledger.lockedUntil > Date.now()) return setError({ field: "code", text: `محاولات كثيرة. حاول بعد ${clock((ledger.lockedUntil - Date.now()) / 1000)}.` });
    setBusy(true);
    setError(null);
    try {
      if (purpose === "link") {
        await otp.linkVerify(normalized, value);
        noteSuccess(store(), normalized);
        onLinked?.();
      } else if (purpose === "confirm") {
        await otp.confirmVerify(value);
        noteSuccess(store(), normalized);
        onConfirmed?.();
      } else {
        const profile = await otp.verify(normalized, value, creating ? name : "");
        noteSuccess(store(), normalized);
        onSignedIn?.(profile);
      }
    } catch (e) {
      const err = e instanceof OtpError ? e : null;
      if (err?.kind === "expired") {
        const l = noteWrong(store(), normalized);
        setNow(Date.now());
        setError({ field: "code", text: l.lockedUntil > Date.now() ? "محاولات خاطئة كثيرة. أُوقف الإدخال 10 دقائق لحماية حسابك." : err.message });
      } else if (err?.kind === "no_account") {
        setStep("phone");
        setError({ field: "phone", text: err.message });
      } else setError({ field: "code", text: err?.message ?? "تعذّر التحقق. حاول مرة ثانية." });
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  if (step === "no_account") {
    return (
      <div className="space-y-3 text-sm">
        <div role="alert" className="rounded-xl bg-saffron-100 px-3 py-3 text-center text-saffron-800">
          <p className="font-semibold">ما لقينا حسابًا بهذا الرقم</p>
          <p dir="ltr" className="mt-1 text-xl font-bold tabular-nums">{normalized ? formatPhoneDisplay(normalized) : phone}</p>
          <p className="mt-1">راجع آخر الأرقام، فقد يكون فيه رقم مكتوب بالغلط.</p>
        </div>
        <Button size="lg" className="w-full" onClick={() => { setError(null); setCreating(false); setStep("phone"); }}>
          صحّح الرقم
        </Button>
        {onUsePassword && (
          <Button variant="secondary" className="w-full" onClick={onUsePassword}>
            أدخل بالرمز السري
          </Button>
        )}
        <details className="border-t border-sand-200 pt-1">
          <summary className="flex min-h-11 cursor-pointer items-center justify-center font-semibold text-teal-700">الرقم صحيح وما عندي حساب</summary>
          <div className="space-y-3 pt-1">
            <Field label="اسمك" error={error?.field === "name" ? error.text : null} errorId="sms-name-error">
              <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: محمد" autoComplete="name" aria-invalid={error?.field === "name"} aria-describedby={error?.field === "name" ? "sms-name-error" : undefined} />
            </Field>
            <Button
              variant="secondary"
              className="w-full"
              disabled={busy}
              onClick={() => {
                setCreating(true);
                void send(true);
              }}
            >
              {busy ? "لحظة…" : "أنشئ حسابًا جديدًا بهذا الرقم"}
            </Button>
            {error && error.field !== "name" && <p role="alert" className="font-semibold text-over-600">{error.text}</p>}
          </div>
        </details>
      </div>
    );
  }

  if (step === "code") {
    return (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void verify();
        }}
      >
        <p className="text-sm text-ink-700">
          أرسلنا رمزًا من {OTP_LENGTH} أرقام إلى <bdi dir="ltr" className="font-semibold">{normalized ? formatPhoneDisplay(normalized) : ""}</bdi>
        </p>
        <Field label="رمز التحقق" error={error?.field === "code" ? error.text : null} errorId="sms-code-error">
          <TextInput
            ref={codeRef}
            value={code}
            onChange={(e) => {
              const v = cleanCode(e.target.value);
              setCode(v);
              setError(null);
              if (v.length === OTP_LENGTH) void verify(v);
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            name="one-time-code"
            dir="ltr"
            maxLength={OTP_LENGTH + 4}
            placeholder="••••••"
            aria-invalid={error?.field === "code"}
            aria-describedby={error?.field === "code" ? "sms-code-error" : undefined}
            className="text-center text-2xl font-bold tracking-[0.5em]"
          />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={busy || code.length !== OTP_LENGTH}>
          {busy ? "لحظة…" : purpose === "link" ? "تأكيد الربط" : purpose === "confirm" ? "تأكيد" : "دخول"}
        </Button>
        <div className="flex items-center justify-between text-xs">
          <button type="button" className="min-h-11 font-semibold text-teal-700" onClick={() => setStep("phone")}>
            غيّر الرقم
          </button>
          {wait ? (
            <span className="text-ink-500" aria-live="polite">إعادة الإرسال بعد {clock(wait)}</span>
          ) : (
            <button type="button" className="min-h-11 font-semibold text-teal-700 disabled:opacity-50" disabled={busy} onClick={() => void send()}>
              أعد إرسال الرمز
            </button>
          )}
        </div>
      </form>
    );
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void send(false);
      }}
    >
      <Field label="رقم الجوال" error={error?.field === "phone" ? error.text : null} errorId="sms-phone-error" hint={normalized ? <>✓ <bdi dir="ltr">{formatPhoneDisplay(normalized)}</bdi></> : "أرقام السعودية فقط حاليًا"}>
        <div className="flex gap-2" dir="ltr">
          <span className="grid h-11 shrink-0 place-items-center rounded-xl bg-sand-100 px-3 text-sm font-semibold text-ink-700">🇸🇦 +966</span>
          <TextInput
            value={phone}
            onChange={(e) => {
              const v = toLatinDigits(e.target.value);
              setPhone(v);
              onPhone?.(v);
              setError(null);
            }}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            placeholder="05x xxx xxxx"
            aria-label="رقم الجوال"
            aria-invalid={error?.field === "phone"}
            aria-describedby={error?.field === "phone" ? "sms-phone-error" : undefined}
            readOnly={purpose !== "login" && !!initialPhone}
            className="min-w-0 flex-1 text-left text-base tracking-wide"
          />
        </div>
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={busy || !!wait}>
        {busy ? "لحظة…" : wait ? `أرسل الرمز بعد ${clock(wait)}` : "أرسل رمز التحقق"}
      </Button>
    </form>
  );
}
