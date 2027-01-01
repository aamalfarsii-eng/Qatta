"use client";

import { clearEarlyPhone, earlyPhone } from "@/lib/boot";
import { firstLoginError, loginErrors, type LoginErrors, type LoginField } from "@/lib/loginErrors";
import { recoveryRoute } from "@/lib/recovery";
import { Mascot } from "@/components/art/Mascot";
import { BrandSignature } from "@/components/brand/BrandMark";
import { useEffect, useRef, useState } from "react";
import type { Profile } from "@/types/budget";
import { COUNTRY_OPTIONS, DEFAULT_COUNTRY_CODE, formatPhoneDisplay, guessCountryCode, countryCodeOf, moreCountryOptions, isValidPhone, normalizePhone, phoneProblem, toLatinDigits } from "@/lib/phone";
import { MIN_PASSWORD_LENGTH, type StorageAdapter } from "@/lib/storage";
import { Button, Field, Segmented, Select, Sheet, TextInput } from "../ui";
import { ThemePicker } from "../theme/ThemePicker";
import { WaveRule } from "../art/SeaArt";
import { EmailReset } from "./EmailRecovery";
import { SmsCode } from "./SmsCode";
import { readPending } from "@/lib/pendingCode";
import { LangSwitch } from "../LangSwitch";
import { getLang } from "@/lib/i18n";
import { smsLoginEnabled } from "@/lib/smsFlag";

export function PhoneLogin({ storage, onSignedIn, onRegistered, onDemo, initialMode = "signin" }: { storage: StorageAdapter; onSignedIn: (p: Profile) => void; onRegistered?: (p: Profile) => void; onDemo?: () => void; initialMode?: "signin" | "signup" }) {
  const [mailReady, setMailReady] = useState(false);
  const [demo,example]=useState(false);
  const [third,include]=useState(false);
  const [country, setCountry] = useState(DEFAULT_COUNTRY_CODE);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<"signup" | "signin">(initialMode);
  const [busy, setBusy] = useState(false);
  const [theming, setTheming] = useState(false);
  const sms = !!storage.otp && smsLoginEnabled();
  const [method, setMethod] = useState<"sms" | "password">(sms ? "sms" : "password");
  /** «نسيت الرمز السري؟» مفتوحة: تظهر من شاشة الرسالة ومن شاشة الرمز */
  const [forgot, setForgot] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** خطأ كل حقل يظهر تحته، وكلها معًا */
  const [fieldErrors, setFieldErrors] = useState<LoginErrors>({});
  const form = useRef<HTMLFormElement>(null);
  const clearErrors = () => {
    setError(null);
    setFieldErrors({});
  };
  const clearField = (field: LoginField) => {
    setError(null);
    setFieldErrors((e) => ({ ...e, [field]: undefined }));
  };

  // بقية دول العالم تُضاف بعد فتح الصفحة، فلا تثقل أول ظهور
  const [more, setMore] = useState<ReturnType<typeof moreCountryOptions>>([]);
  useEffect(() => {
    const here = guessCountryCode();
    setCountry(here);
    setMore(moreCountryOptions(getLang()));
    // رسالة SMS للأرقام السعودية فقط، فمن خارجها يبدأ بالرمز السري
    if (here !== DEFAULT_COUNTRY_CODE) setMethod("password");
  }, []);

  const normalized = normalizePhone(phone, country);
  const valid = isValidPhone(normalized);
  const problem = phoneProblem(phone, country);
  const recovery = recoveryRoute(phone, country, sms, storage.mode === "local");

  // إذا كتب الرقم برمز دولة، نحدّث قائمة الدولة تلقائياً
  const onPhone = (raw: string) => {
    // الأرقام العربية بين مسافات تُعرض معكوسة حتى في حقل LTR (قاعدة اتجاه النص)، فنحوّلها للاتينية أثناء الكتابة
    const v = toLatinDigits(raw);
    setPhone(v);
    clearField("phone");
    const n = normalizePhone(v, country);
    if (n && isValidPhone(n)) {
      const c = countryCodeOf(n);
      if (c && c !== country) setCountry(c);
    }
  };

  useEffect(() => {
    const typed = earlyPhone();
    if (typed) onPhone(typed);
    clearEarlyPhone();
    // خرج ليقرأ رمز الاستعادة ورجع والصفحة تحمّلت من جديد: نفتح له نفس الخطوة
    const waiting = readPending("email-reset");
    if (!waiting) return;
    onPhone(waiting.replace(/^\+966/, "0"));
    setMode("signin");
    setMethod("password");
    openForgot();
  }, []);

  // يُسأل الخادم عند كل فتح، فمن فتح الصفحة قبل تفعيل البريد لا يحتاج تحديثها
  const openForgot = () => {
    setForgot(true);
    if (!mailReady) void storage.recovery?.ready().then(setMailReady);
  };

  const submit = async () => {
    const found = loginErrors(mode, { name, phone, country, password }, MIN_PASSWORD_LENGTH);
    const first = firstLoginError(found);
    if (first || !normalized) {
      setError(null);
      setFieldErrors(found);
      form.current?.querySelector<HTMLInputElement>(`[data-login-field="${first}"]`)?.focus();
      return;
    }
    setBusy(true);
    clearErrors();
    try {
      (mode === "signup" ? onRegistered ?? onSignedIn : onSignedIn)(mode === "signup" ? await storage.signUp(normalized, password, name) : await storage.signIn(normalized, password));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "حدث خطأ";
      setError(msg);
      if (mode === "signup" && msg.includes("مسجّل")) setMode("signin");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hisaab-login-bg fixed inset-0 overflow-y-auto overscroll-none text-white">
      <span aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <span className="aurora"><i /><i /><i /></span>
      </span>
      <div
        className="login-compact relative mx-auto flex min-h-full w-full max-w-md flex-col justify-center px-6 lg:grid lg:max-w-5xl lg:grid-cols-2 lg:items-center lg:gap-x-14 lg:px-10"
        style={{
          paddingTop: "calc(env(safe-area-inset-top) + 2.5rem)",
          paddingBottom: "max(env(safe-area-inset-bottom), 1.5rem)",
        }}
      >
        <div className="login-intro">
        <h1 className="space-y-4">
          <BrandSignature width={224} className="h-auto w-44 sm:w-56" priority />
          <span className="title-md block text-white">
            كل حساباتك، في حِسبة واحدة.
          </span>
        </h1>
        <p className="benefits lede mt-4 flex items-start gap-2.5 text-teal-100">
          <WaveRule className="mt-2.5 h-2 w-5 shrink-0 text-saffron-500" />
          <span>نظّم مصروفك، قسّم تكاليف رحلاتك، تابع مشاريعك، واحفظ فواتيرك في مكان واحد.</span>
        </p>
        <div className="mt-5 flex gap-2">
          <Button className="flex-1" onClick={() => (onDemo ? onDemo() : example(true))}>جرّب حِسبة مجانًا</Button>
          <Button variant="secondary" className="flex-1" onClick={() => { setMode("signin"); clearErrors(); requestAnimationFrame(() => { const el = document.querySelector<HTMLInputElement>(".login-card input"); el?.scrollIntoView({ block: "center", behavior: "smooth" }); el?.focus({ preventScroll: true }); }); }}>تسجيل الدخول</Button>
        </div>
        <div className="login-art relative z-20 mt-4 flex justify-center lg:mt-8"><Mascot mood="hello" size={120} /></div>
        </div>

        <div className="login-card glass relative z-10 -mt-10 rounded-[28px] lg:mt-0 !bg-surface/90 px-6 pb-6 pt-7 text-ink-900">
          {/* التجربة قبل رقم الجوال: يتعرف على حسبة بدون تسجيل */}
          <section aria-label="جرّب حِسبة بدون تسجيل" className="try-box mb-5">
            <p className="text-sm font-bold text-ink-900">جرّب حِسبة بدون تسجيل</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" className="try-way press" onClick={() => example(true)}>
                <b>قسّم مصروف بين ثلاثة</b>
                <small>نتيجة فورية</small>
              </button>
              {onDemo && (
                <button type="button" className="try-way press is-main" onClick={onDemo}>
                  <b>استكشف حِسبة</b>
                  <small>ببيانات نموذجية</small>
                </button>
              )}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-700">التجربة على جهازك فقط وما تنحفظ في السحابة. لما تسجّل، تقدر تنقل الأحداث الجديدة اللي سويتها في التجربة لحسابك.</p>
          </section>
          <Segmented
            value={mode}
            onChange={(m) => {
              setMode(m);
              clearErrors();
            }}
            options={[
              { value: "signup", label: "حساب جديد" },
              { value: "signin", label: "دخول" },
            ]}
            className="mb-4 w-full [&>button]:flex-1"
          />
          {sms && mode === "signin" && (
            <div className="mb-4 flex justify-center gap-1 text-xs" role="radiogroup" aria-label="طريقة الدخول">
              {([["sms", "برسالة SMS"], ["password", "بالرمز السري"]] as const).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={method === v}
                  onClick={() => setMethod(v)}
                  className={method === v ? "min-h-11 rounded-full bg-teal-50 px-4 font-bold text-teal-900" : "min-h-11 rounded-full px-4 font-semibold text-ink-500"}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {sms && mode === "signin" && method === "sms" ? (
            <>
              <SmsCode initialPhone={recovery.phone} otp={storage.otp!} purpose="login" onSignedIn={onSignedIn} onPhone={onPhone} onUsePassword={() => setMethod("password")} />
              <button type="button" className="mt-1 min-h-11 w-full text-sm font-semibold text-teal-700" onClick={() => { clearErrors(); openForgot(); setMethod("password"); }}>نسيت الرمز السري؟</button>
              <p className="mt-3 text-center text-xs leading-relaxed text-ink-500">
                باستخدام حسبة أنت توافق على <a href="/terms" className="font-semibold text-teal-700 underline">الشروط</a> و
                <a href="/privacy" className="font-semibold text-teal-700 underline">سياسة الخصوصية</a>.
              </p>
            </>
          ) : (
        <form
          ref={form}
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {mode === "signup" && (
            <Field label="اسمك" error={fieldErrors.name} errorId="name-error">
              <TextInput
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  clearField("name");
                }}
                placeholder="مثال: محمد"
                autoComplete="name"
                data-login-field="name"
                aria-invalid={!!fieldErrors.name}
                aria-describedby={fieldErrors.name ? "name-error" : undefined}
              />
            </Field>
          )}
          <Field
            group
            label="رقم الجوال"
            error={fieldErrors.phone}
            errorId="phone-error"
            hint={normalized && valid ? <>✓ <bdi dir="ltr">{formatPhoneDisplay(normalized)}</bdi></> : phone.trim() && problem ? problem : "اختر الدولة ثم اكتب رقمك"}
          >
            <div className="flex gap-2" dir="ltr">
              <Select value={country} onChange={(e) => setCountry(e.target.value)} className="shrink-0 !px-1" style={{ width: "6.4rem", flex: "0 0 6.4rem" }} aria-label="رمز الدولة">
                {COUNTRY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code} title={c.name}>
                    {c.flag} +{c.code}{c.code === country ? "" : ` ${c.name}`}
                  </option>
                ))}
                {more.length > 0 && <optgroup label="دول أخرى">
                  {more.map((c) => (
                    <option key={c.code} value={c.code} translate="no" title={c.name}>{c.flag} +{c.code}{c.code === country ? "" : ` ${c.name}`}</option>
                  ))}
                </optgroup>}
              </Select>
              <TextInput
                value={phone}
                onChange={(e) => onPhone(e.target.value)}
                inputMode="tel"
                autoComplete="tel"
                name="username"
                placeholder={country === "966" ? "05x xxx xxxx" : "رقم الجوال"}
                aria-label="رقم الجوال"
                data-login-field="phone"
                aria-invalid={!!fieldErrors.phone}
                aria-describedby={fieldErrors.phone ? "phone-error" : undefined}
                dir="ltr"
                type="tel"
                className="min-w-0 flex-1 text-left text-base tracking-wide"
              />
            </div>
          </Field>
          <Field group label="الرمز السري" error={fieldErrors.password} errorId="password-error" hint={mode === "signup" ? `الحد الأدنى ${MIN_PASSWORD_LENGTH} خانات — احفظه، تحتاجه كل مرة تدخل` : undefined}>
            <div className="relative">
              <TextInput
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearField("password");
                }}
                placeholder={mode === "signup" ? `\u2067الحد الأدنى ${MIN_PASSWORD_LENGTH} خانات\u2069` : undefined}
                data-login-field="password"
                aria-invalid={!!fieldErrors.password}
                aria-describedby={fieldErrors.password ? "password-error" : undefined}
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
                className="press absolute inset-y-0 left-0 min-w-11 rounded-[10px] px-3 text-xs font-semibold text-teal-700 hover:bg-teal-50"
                aria-pressed={showPassword}
              >
                {showPassword ? "إخفاء" : "إظهار"}
              </button>
            </div>
          </Field>
          {mode === "signin" && (
            <details className="text-sm leading-relaxed" open={forgot} onToggle={(e) => { if (e.currentTarget.open) openForgot(); else setForgot(false); }}>
              <summary className="cursor-pointer py-3 font-semibold text-teal-700">نسيت الرمز السري؟</summary>
              {recovery.kind === "sms" ? (
                <>
                  <p>إذا كان رقمك السعودي مربوطًا بحسابك، ادخل برسالة تحقق ثم اكتب رمزًا جديدًا من «حسابي» ← «الرمز السري». لن تُرسل رسالة حتى تطلبها.</p>
                  <button type="button" disabled={busy} className="min-h-11 font-bold text-teal-700 underline"
                    onClick={() => {
                      setPassword("");
                      setShowPassword(false);
                      clearErrors();
                      setMethod("sms");
                    }}>متابعة الدخول برسالة SMS</button>
                </>
              ) : mailReady ? null : (
                <p>{recovery.kind === "local"
                  ? "الحساب محلي ولا يدعم الاستعادة برسالة. لا تمسح بيانات المتصفح."
                  : recovery.kind === "international"
                  ? "الدخول برسالة متاح للأرقام السعودية المرتبطة فقط. لا تتوفر استعادة ذاتية لهذا الرقم حاليًا."
                  : "الدخول برسالة غير متاح حاليًا."} إذا حفظت الرمز في مدير كلمات المرور، ابحث عن حِسبة فيه. لا تشارك الرمز مع أحد.</p>
              )}
              {mailReady && storage.recovery && (
                <div className={recovery.kind === "sms" ? "mt-2 border-t border-sand-200 pt-3" : ""}>
                  <EmailReset recovery={storage.recovery} phone={valid && normalized ? normalized : ""} signIn={(p, pin) => storage.signIn(p, pin)} onSignedIn={onSignedIn} />
                </div>
              )}
            </details>
          )}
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
          <p className="text-center text-xs leading-relaxed">{mode === "signup" && sms ? "بعد إنشاء الحساب نرسل رمزًا إلى جوالك لتأكيد رقمك. احتفظ برمزك السري ولا تشاركه مع أحد." : "رقمك للدخول إلى حسابك. احتفظ برمزك السري ولا تشاركه مع أحد."}</p>
          <p className="text-center text-xs leading-relaxed text-ink-500">
            {mode === "signup" ? "بإنشاء الحساب أنت توافق على " : "باستخدام حسبة أنت توافق على "}
            <a href="/terms" className="font-semibold text-teal-700 underline">الشروط</a> و
            <a href="/privacy" className="font-semibold text-teal-700 underline">سياسة الخصوصية</a>.
          </p>
        </form>
          )}
        <button type="button" onClick={() => setTheming(true)} className="min-h-11 w-full text-xs font-semibold text-ink-500 hover:text-ink-700">
          تغيير المظهر
        </button>
        <div className="mt-1 flex justify-center"><LangSwitch /></div>
        </div>
      </div>
      <Sheet open={demo} onClose={()=>example(false)} title="تجربة قسمة لثلاثة أشخاص">
        <div className="space-y-4 pb-6">
          <p>دفع أحمد 300 ريال عن الجميع. الحساب 240 ريالًا للوجبة و60 ريالًا للحلوى.</p>
          <button className="min-h-12 w-full rounded-xl bg-teal-50 text-teal-900" aria-pressed={third} onClick={()=>include(!third)}>{third?"استبعد سارة من الحلوى":"أشرك سارة في الحلوى"}</button>
          <div aria-live="polite"><p>نصيب أحمد {third?100:110} ريال</p><p>من خالد إلى أحمد {third?100:110} ريال</p><p>من سارة إلى أحمد {third?100:80} ريال</p></div>
          <p>{third?"الحلوى موزعة على الثلاثة، 20 ريالًا لكل شخص.":"سارة تشارك في الوجبة فقط. الحلوى على أحمد وخالد بالتساوي."}</p>
          <div className="flex gap-2">
            {onDemo && <Button variant="secondary" className="flex-1" onClick={()=>{example(false);onDemo()}}>جرّب التطبيق كامل</Button>}
            <Button className="flex-1" onClick={()=>{example(false);setMode("signup")}}>إنشاء حساب</Button>
          </div>
        </div>
      </Sheet>
      <Sheet open={theming} onClose={() => setTheming(false)} title="المظهر">
        <ThemePicker />
      </Sheet>
    </div>
  );
}
