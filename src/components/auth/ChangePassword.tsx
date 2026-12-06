"use client";

import { useState } from "react";
import { MIN_PASSWORD_LENGTH } from "@/lib/storage";
import { Button, Field, TextInput } from "../ui";

/** نموذج تغيير الرمز السري: الحالي ثم الجديد */
export function ChangePasswordForm({ onSubmit, onDone }: { onSubmit: (current: string, next: string) => Promise<void>; onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!current) return setError("اكتب الرمز الحالي");
    if (next.length < MIN_PASSWORD_LENGTH) return setError(`الرمز الجديد لازم يكون ${MIN_PASSWORD_LENGTH} خانات أو أكثر`);
    setBusy(true);
    setError(null);
    try {
      await onSubmit(current, next);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر تغيير الرمز السري");
    } finally {
      setBusy(false);
    }
  };

  const type = show ? "text" : "password";
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Field label="الرمز الحالي">
        <TextInput type={type} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" dir="ltr" className="text-left" />
      </Field>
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
