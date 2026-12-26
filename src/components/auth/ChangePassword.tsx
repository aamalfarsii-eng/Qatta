"use client";

import { useEffect, useState } from "react";
import { MIN_PASSWORD_LENGTH, type OtpAuth } from "@/lib/storage";
import { Button, Field, TextInput } from "../ui";
import { SmsCode } from "./SmsCode";

/** نموذج تغيير الرمز السري: الحالي ثم الجديد. ومن نسي الحالي يؤكد هويته برسالة إلى رقمه المربوط */
export function ChangePasswordForm({ onSubmit, onDone, otp }: { onSubmit: (current: string, next: string) => Promise<void>; onDone: () => void; otp?: OtpAuth }) {
  const [linked, setLinked] = useState<string | null>(null);
  const [way, setWay] = useState<"current" | "code" | "reset">("current");
  useEffect(() => {
    if (!otp) return;
    let live = true;
    // دخل برسالة قبل قليل: لا نطلب الحالي ولا نرسل رسالة ثانية
    void Promise.all([otp.resetReady(), otp.linkedPhone()]).then(([ready, phone]) => {
      if (!live) return;
      setLinked(phone);
      if (ready) setWay("reset");
    }, () => {});
    return () => {
      live = false;
    };
  }, [otp]);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (way === "current" && !current) return setError("اكتب الرمز الحالي");
    if (next.length < MIN_PASSWORD_LENGTH) return setError(`الرمز الجديد لازم يكون ${MIN_PASSWORD_LENGTH} خانات أو أكثر`);
    setBusy(true);
    setError(null);
    try {
      if (way === "reset") await otp!.resetPassword(next);
      else await onSubmit(current, next);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر تغيير الرمز السري");
    } finally {
      setBusy(false);
    }
  };

  if (way === "code" && otp && linked)
    return (
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-ink-700">نرسل رمز تحقق إلى رقمك المربوط، وبعده تكتب رمزًا سريًا جديدًا. بياناتك تبقى كما هي.</p>
        <SmsCode otp={otp} purpose="confirm" initialPhone={linked} onConfirmed={() => { setError(null); setWay("reset"); }} />
        <button type="button" className="min-h-11 text-sm font-semibold text-teal-700" onClick={() => setWay("current")}>تذكرت الرمز الحالي</button>
      </div>
    );

  const type = show ? "text" : "password";
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {way === "reset" ? (
        <p className="rounded-xl bg-save-50 px-3 py-3 text-sm font-semibold text-save-600">تأكدنا من رقمك. اكتب الرمز السري الجديد خلال 10 دقائق.</p>
      ) : (
        <div>
          <Field label="الرمز الحالي">
            <TextInput type={type} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" dir="ltr" className="text-left" />
          </Field>
          {linked && (
            <button type="button" className="min-h-11 text-sm font-semibold text-teal-700" onClick={() => { setError(null); setWay("code"); }}>
              نسيت الرمز الحالي؟
            </button>
          )}
        </div>
      )}
      <Field label="الرمز الجديد" hint={`${MIN_PASSWORD_LENGTH} خانات أو أكثر — احفظه`}>
        <TextInput type={type} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" dir="ltr" className="text-left" />
      </Field>
      <label className="flex items-center gap-2 text-sm text-ink-700">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4 accent-teal-700" />
        إظهار الرموز
      </label>
      {error && (
        <p role="alert" className="text-sm font-semibold text-over-600">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={busy}>
        {busy ? "لحظة…" : "حفظ الرمز الجديد"}
      </Button>
    </form>
  );
}
