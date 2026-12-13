"use client";

import { BrandSignature } from "@/components/brand/BrandMark";
import { useEffect, useState } from "react";
import type { Profile } from "@/types/budget";
import { COUNTRY_OPTIONS, DEFAULT_COUNTRY_CODE, formatPhoneDisplay, guessCountryCode, isValidPhone, normalizePhone, phoneProblem } from "@/lib/phone";
import { MIN_PASSWORD_LENGTH, type StorageAdapter } from "@/lib/storage";
import { Button, Field, Segmented, Select, Sheet, TextInput } from "../ui";
import { ThemePicker } from "../theme/ThemePicker";
import { SeaHorizon, WaveRule } from "../art/SeaArt";

export function PhoneLogin({ storage, onSignedIn }: { storage: StorageAdapter; onSignedIn: (p: Profile) => void }) {
  const [country, setCountry] = useState(DEFAULT_COUNTRY_CODE);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [busy, setBusy] = useState(false);
  const [theming, setTheming] = useState(false);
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

  const submit = async () => {
    if (!normalized || !valid) return setError(problem ?? "اكتب رقم الجوال");
    if (mode === "signup" && !name.trim()) return setError("اكتب اسمك ليظهر للمشاركين");
    if (password.length < (mode === "signup" ? MIN_PASSWORD_LENGTH : 1)) {
      return setError(mode === "signup" ? `الرمز السري لازم يكون ${MIN_PASSWORD_LENGTH} خانات أو أكثر` : "اكتب الرمز السري");
    }
    setBusy(true);
    setError(null);
    try {
      onSignedIn(mode === "signup" ? await storage.signUp(normalized, password, name) : await storage.signIn(normalized, password));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "حدث خطأ";
      setError(msg);
      if (mode === "signup" && msg.includes("مسجّل")) setMode("signin");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden hisaab-login-bg text-white">
      <span aria-hidden className="water-light" />
      <button
        type="button"
        onClick={() => setTheming(true)}
        className="press safe-top absolute left-4 top-4 z-10 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] hover:bg-white/20"
      >
        المظهر
      </button>
      <div className="stagger safe-top relative mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-20 sm:pt-24">
        <h1 className="space-y-4">
          <BrandSignature width={224} className="h-auto w-44 sm:w-56" priority />
          <span className="title-md block text-white">
            خطّط للميزانية، وقسّم المصاريف بالعدل.
          </span>
        </h1>
        <ul className="lede mt-5 space-y-1.5 text-teal-100">
          {["المخطط مقابل الفعلي لحظة بلحظة، بأي عملة.", "مصروف البيت وصناديقك المشتركة، شهراً بشهر.", "أقل عدد تحويلات للتصفية، ورابط يفتح لأي أحد."].map((line) => (
            <li key={line} className="flex items-center gap-2.5">
              <WaveRule className="h-2 w-5 shrink-0 text-saffron-500" />
              {line}
            </li>
          ))}
        </ul>
        <figure className="painting mb-7 mt-auto pt-8">
          <div className="painting-canvas">
            <div className="mat">
              <SeaHorizon className="h-24 w-full sm:h-28" />
            </div>
          </div>
          <figcaption className="plaque">
            <b>غروب على الخليج</b>، من مجموعة حسبة
          </figcaption>
        </figure>
      </div>

      <div className="glass dock-in safe-bottom relative mx-auto w-full max-w-md rounded-t-[32px] !bg-surface/90 px-6 pb-6 pt-7 text-ink-900">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Segmented
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError(null);
            }}
            options={[
              { value: "signup", label: "حساب جديد" },
              { value: "signin", label: "دخول" },
            ]}
            className="grid w-full grid-cols-2"
          />
          {mode === "signup" && (
            <Field label="اسمك">
              <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: محمد" autoComplete="name" />
            </Field>
          )}
          <Field group label="رقم الجوال" hint={normalized && valid ? <>✓ <bdi dir="ltr">{formatPhoneDisplay(normalized)}</bdi></> : phone.trim() && problem ? problem : "اختر الدولة ثم اكتب رقمك"}>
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
                name="username"
                placeholder={country === "966" ? "05x xxx xxxx" : "رقم الجوال"}
                aria-label="رقم الجوال"
                type="tel"
                className="min-w-0 flex-1 text-left text-base tracking-wide"
              />
            </div>
          </Field>
          <Field group label="الرمز السري" hint={mode === "signup" ? `${MIN_PASSWORD_LENGTH} خانات أو أكثر — احفظه، تحتاجه كل مرة تدخل` : undefined}>
            <div className="relative">
              <TextInput
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                type={showPassword ? "text" : "password"}
                name="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                aria-label="الرمز السري"
                dir="ltr"
                className="pe-3 ps-16 text-left text-base tracking-wide"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="press absolute inset-y-1 left-1 rounded-[10px] px-3 text-xs font-semibold text-teal-700 hover:bg-teal-50"
                aria-pressed={showPassword}
              >
                {showPassword ? "إخفاء" : "إظهار"}
              </button>
            </div>
          </Field>
          {error && (
            <p role="alert" className="text-sm font-semibold text-over-600">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? "لحظة…" : mode === "signup" ? "إنشاء الحساب" : "دخول"}
          </Button>
          {storage.mode === "local" && (
            <p className="text-center text-xs leading-relaxed text-ink-500">
              حسابك وبياناتك محفوظة على هذا الجهاز. لتدخل من جهاز ثاني نحتاج تفعيل المزامنة السحابية.
            </p>
          )}
        </form>
      </div>
      <Sheet open={theming} onClose={() => setTheming(false)} title="المظهر">
        <ThemePicker />
      </Sheet>
    </div>
  );
}
