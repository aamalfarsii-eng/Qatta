"use client";

import { useEffect, useState } from "react";
import type { Profile } from "@/types/budget";
import { COUNTRY_OPTIONS, DEFAULT_COUNTRY_CODE, formatPhoneDisplay, guessCountryCode, isValidPhone, normalizePhone, phoneProblem } from "@/lib/phone";
import type { StorageAdapter } from "@/lib/storage";
import { Button, Field, Select, TextInput } from "../ui";

export function PhoneLogin({ storage, onSignedIn }: { storage: StorageAdapter; onSignedIn: (p: Profile) => void }) {
  const [country, setCountry] = useState(DEFAULT_COUNTRY_CODE);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setCountry(guessCountryCode()), []);

  const normalized = normalizePhone(phone, country);
  const valid = isValidPhone(normalized);
  const problem = phoneProblem(phone, country);

  // إذا كتب الرقم برمز دولة، نحدّث قائمة الدولة تلقائياً
  const onPhone = (v: string) => {
    setPhone(v);
    setError(null);
    const n = normalizePhone(v, country);
    if (n && isValidPhone(n)) {
      const d = n.slice(1);
      const c = [...COUNTRY_OPTIONS].sort((a, b) => b.code.length - a.code.length).find((x) => d.startsWith(x.code));
      if (c && c.code !== country) setCountry(c.code);
    }
  };

  const start = async () => {
    if (!normalized || !valid) return setError(problem ?? "اكتب رقم الجوال");
    if (!name.trim()) return setError("اكتب اسمك ليظهر للمشاركين");
    setBusy(true);
    setError(null);
    try {
      const r = await storage.startPhoneSignIn(normalized, name);
      if (r.otpRequired) setStep("otp");
      else if (r.profile) onSignedIn(r.profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ");
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!normalized) return;
    setBusy(true);
    setError(null);
    try {
      onSignedIn(await storage.verifyPhoneOtp(normalized, otp, name));
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[radial-gradient(120%_70%_at_80%_0%,#1d8077_0%,#0c3a37_50%,#072624_100%)] text-white">
      <div aria-hidden className="pointer-events-none absolute -left-24 top-1/3 h-72 w-72 rounded-full bg-[#2aa194]/30 blur-3xl" />
      <div className="stagger safe-top relative mx-auto w-full max-w-md flex-1 px-6 pt-14">
        <div className="ambient fab-glow mb-2 inline-flex"><div className="fab-core inline-flex h-14 w-14 items-center justify-center rounded-[18px] font-display text-3xl font-bold">ح</div></div>
        <h1 className="font-display mt-4 text-4xl font-bold leading-tight">
          حسبة
          <span className="mt-1 block font-sans text-lg font-medium text-teal-100">ميزانية السفرات والمناسبات… والقطة بدون إحراج</span>
        </h1>
        <ul className="mt-6 space-y-2 text-sm text-teal-100">
          <li>• قارن المخطط بالفعلي لحظة بلحظة، بأي عملة</li>
          <li>• قسّم المصاريف بالحصص واستبعد من لم يشارك</li>
          <li>• أقل عدد تحويلات لتصفية الحساب، ورابط يفتح لأي أحد بدون تطبيق</li>
        </ul>
      </div>

      <div className="glass dock-in safe-bottom relative mx-auto w-full max-w-md rounded-t-[32px] !bg-white/90 px-6 pb-6 pt-7 text-ink-900">
        {step === "phone" ? (
          <div className="space-y-4">
            <Field label="اسمك">
              <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: محمد" autoComplete="name" />
            </Field>
            <Field group label="رقم الجوال" hint={normalized && valid ? <>✓ سيُحفظ كـ <bdi dir="ltr">{formatPhoneDisplay(normalized)}</bdi></> : phone.trim() && problem ? problem : "اختر الدولة ثم اكتب رقمك"}>
              <div className="flex gap-2" dir="ltr">
                <Select value={country} onChange={(e) => setCountry(e.target.value)} className="shrink-0" style={{ width: "8.25rem", flex: "0 0 8.25rem" }} aria-label="رمز الدولة">
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} +{c.code}
                    </option>
                  ))}
                </Select>
                <TextInput
                  value={phone}
                  onChange={(e) => onPhone(e.target.value)}
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder={country === "966" ? "05x xxx xxxx" : "رقم الجوال"}
                  aria-label="رقم الجوال"
                  type="tel"
                  className="min-w-0 flex-1 text-left text-base tracking-wide"
                  onKeyDown={(e) => e.key === "Enter" && start()}
                />
              </div>
            </Field>
            {error && <p className="text-sm font-semibold text-over-600">{error}</p>}
            <Button size="lg" className="w-full" onClick={start} disabled={busy}>
              {busy ? "جارٍ المتابعة…" : storage.mode === "cloud" ? "إرسال رمز التحقق" : "متابعة"}
            </Button>
            {storage.mode === "local" && (
              <p className="text-center text-[11px] text-ink-500">
                الوضع المحلي: تُحفظ البيانات على هذا الجهاز. اربط Supabase لتفعيل المزامنة والتحقق برسالة SMS.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-ink-700">
              أرسلنا رمزاً إلى <span className="num font-bold">{formatPhoneDisplay(normalized)}</span>
            </p>
            <Field label="رمز التحقق">
              <TextInput
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                className="text-center text-lg tracking-[0.5em]"
                onKeyDown={(e) => e.key === "Enter" && verify()}
              />
            </Field>
            {error && <p className="text-sm font-semibold text-over-600">{error}</p>}
            <Button size="lg" className="w-full" onClick={verify} disabled={busy || otp.length < 4}>
              {busy ? "جارٍ التحقق…" : "تأكيد"}
            </Button>
            <Button variant="ghost" className="w-full" onClick={() => setStep("phone")}>
              تغيير الرقم
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
