"use client";
// أول دخول برسالة لحساب أُنشئ بالرمز السري ولم يتأكد رقمه من قبل.
// قد يكون شخص آخر سجّل بالرقم، فالخيار الأساسي رمز جديد يُخرج غيره. ومن أنشأ الحساب بنفسه يبقي رمزه.
import { useState } from "react";
import { MIN_PASSWORD_LENGTH, type OtpAuth } from "@/lib/storage";
import { BrandMark } from "../brand/BrandMark";
import { Button, Card, Field, TextInput } from "../ui";

export function FirstSmsEntry({ otp, onDone }: { otp: OtpAuth; onDone: () => void }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choose = async (next: string | null) => {
    if (busy) return;
    if (next !== null && next.length < MIN_PASSWORD_LENGTH) return setError(`الرمز الجديد لازم يكون ${MIN_PASSWORD_LENGTH} خانات أو أكثر`);
    setBusy(true);
    setError(null);
    try {
      await otp.choosePin(next);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر حفظ الرمز السري");
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="hero-bg grid min-h-dvh place-items-center px-4 py-8 safe-top">
      <Card className="w-full max-w-md space-y-4 p-5">
        <div className="flex items-center gap-3">
          <BrandMark size={40} className="rounded-xl" />
          <div className="min-w-0">
            <h1 className="title-md">دخلت حسابك برسالة</h1>
            <p className="text-sm text-ink-500">وصار رقمك مؤكدًا. تدخل برسالة كل مرة.</p>
          </div>
        </div>
        <p className="text-sm leading-relaxed text-ink-700">لهذا الحساب رمز سري قديم. إذا ما كنت أنت من أنشأه، أو نسيته، فاختر رمزًا جديدًا: يخرج أي جهاز آخر من الحساب، ويُلغى بريد الاستعادة القديم.</p>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void choose(pin); }}>
          <Field label="الرمز السري الجديد" hint={`${MIN_PASSWORD_LENGTH} خانات أو أكثر — احفظه`} error={error} errorId="first-pin-error">
            <TextInput type="password" value={pin} onChange={(e) => { setPin(e.target.value); setError(null); }} autoComplete="new-password" dir="ltr" className="text-left" aria-invalid={!!error} aria-describedby={error ? "first-pin-error" : undefined} />
          </Field>
          <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "لحظة…" : "حفظ الرمز الجديد"}</Button>
        </form>
        <Button variant="secondary" className="w-full" disabled={busy} onClick={() => void choose(null)}>أنا أنشأت الحساب، أبقِ رمزي الحالي</Button>
      </Card>
    </main>
  );
}
