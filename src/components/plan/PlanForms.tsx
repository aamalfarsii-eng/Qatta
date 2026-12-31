"use client";

import { homeCurrency } from "@/lib/homeCurrency";
import { useState } from "react";
import type { Profile } from "@/types/budget";
import { SUPPORTED_CURRENCIES } from "@/types/budget";
import type { Household, HouseholdSettings, LineKind, MoneyLine, PlanBundle, SavingRule } from "@/types/plan";
import { DEFAULT_SETTINGS } from "@/types/plan";
import { newLine } from "@/lib/plan";
import { currencySymbol, formatMoney } from "@/lib/format";
import { monthKeyOf } from "@/lib/monthly";
import { PointsCost, PointsLeft } from "../points/Points";
import { AmountInput, Button, Field, Segmented, Select, TextInput, cx } from "../ui";

export interface SetupResult {
  name: string;
  currency: string;
  settings: HouseholdSettings;
  emergencyGoal: number;
  lines: (plan: PlanBundle, ownerId: string) => MoneyLine[];
}

const FIXED_PRESETS = ["الإيجار أو القسط السكني", "الكهرباء والماء", "الجوال والإنترنت", "أقساط وتمويل", "المدارس", "العاملة أو السائق"];
const VARIABLE_PRESETS = ["المقاضي", "البنزين", "المطاعم والقهوة", "الترفيه والطلعات"];

/** إعداد أول مرة: الدخل، المصاريف الأساسية، ونسب الادخار. كل شيء يتعدّل بعدها */
export function SetupForm({ profile, onSubmit }: { profile: Profile; onSubmit: (r: SetupResult) => Promise<void> | void }) {
  const [name, setName] = useState("بيتنا");
  const [currency, setCurrency] = useState<string>(() => homeCurrency());
  const [income, setIncome] = useState<number | null>(null);
  const [payday, setPayday] = useState<number | null>(27);
  const [fixed, setFixed] = useState<Record<string, number | null>>({});
  const [variable, setVariable] = useState<Record<string, number | null>>({});
  const [emergency, setEmergency] = useState<SavingRule>(DEFAULT_SETTINGS.emergency);
  const [investment, setInvestment] = useState<SavingRule>(DEFAULT_SETTINGS.investment);
  const [busy, setBusy] = useState(false);
  const money = (v: number) => formatMoney(v, currency);
  const goal = (income ?? 0) * 3;
  const out = [...Object.values(fixed), ...Object.values(variable)].reduce<number>((a, v) => a + (v ?? 0), 0);

  const submit = async () => {
    setBusy(true);
    const key = monthKeyOf();
    await onSubmit({
      name,
      currency,
      settings: { emergency, investment, setupDone: true },
      emergencyGoal: goal,
      lines: (plan, ownerId) => {
        const make = (kind: LineKind, title: string, planned: number, day: number | null = null) => newLine(plan, ownerId, { kind, monthKey: key, title, planned, day });
        const ls: MoneyLine[] = [];
        if (income && income > 0) ls.push(make("income", "الراتب", income, payday));
        for (const [t, v] of Object.entries(fixed)) if (v && v > 0) ls.push(make("fixed", t, v));
        for (const [t, v] of Object.entries(variable)) if (v && v > 0) ls.push(make("variable", t, v));
        return ls;
      },
    });
    setBusy(false);
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <StepTitle n={1} title="البيت والعملة" />
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <Field label="اسم الميزانية">
            <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="بيتنا" />
          </Field>
          <Field label="العملة">
            <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {currencySymbol(c)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </section>

      <section className="space-y-3">
        <StepTitle n={2} title={`كم يدخل البيت كل شهر يا ${profile.displayName.split(" ")[0]}؟`} />
        <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
          <Field label="الراتب أو الدخل المتوقع" hint="لو عندكم أكثر من دخل، تضيفونه بعدين.">
            <AmountInput value={income} onCommit={setIncome} nullable ariaLabel="الدخل الشهري" className="h-12 text-lg" />
          </Field>
          <Field label="يوم نزوله">
            <AmountInput value={payday} onCommit={(v) => setPayday(v == null ? null : Math.min(31, Math.max(1, Math.round(v))))} nullable ariaLabel="يوم نزول الراتب" className="h-12" />
          </Field>
        </div>
      </section>

      <section className="space-y-3">
        <StepTitle n={3} title="المصاريف الثابتة" hint="تتكرر كل شهر تلقائياً. اترك اللي ما يخصك فاضي." />
        <PresetRows presets={FIXED_PRESETS} values={fixed} onChange={setFixed} />
        <StepTitle title="المصاريف المتغيرة بسقف" hint="سقف شهري تراقبه، والمصروف الفعلي تسجله أول بأول." />
        <PresetRows presets={VARIABLE_PRESETS} values={variable} onChange={setVariable} />
      </section>

      <section className="space-y-3">
        <StepTitle n={4} title="الادخار من كل دخل" />
        <RuleField label="الطوارئ" rule={emergency} onChange={setEmergency} currency={currency} />
        <RuleField label="الاستثمار" rule={investment} onChange={setInvestment} currency={currency} />
        {goal > 0 && <p className="text-xs text-ink-500">هدف الطوارئ المقترح: دخل ثلاثة أشهر، يعني <b className="num">{money(goal)}</b>. تقدر تغيّره من الفائض.</p>}
      </section>

      {income != null && income > 0 && (
        <div className="rounded-2xl bg-teal-50 px-4 py-3 text-sm text-teal-900">
          بعد المصاريف المخططة يبقى لك تقريباً <b className="num">{money(income - out)}</b> قبل الادخار.
        </div>
      )}

      <Button size="lg" className="w-full" disabled={busy} onClick={submit}>
        {busy ? "جارٍ التجهيز…" : "جهّز خطة الشهر"} <PointsCost kind="home" />
      </Button>
      <PointsLeft />
    </div>
  );
}

function StepTitle({ n, title, hint }: { n?: number; title: string; hint?: string }) {
  return (
    <div className="flex items-start gap-2.5">
      {n != null && <span className="num mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-saffron-500 text-xs font-bold text-white">{n}</span>}
      <div>
        <p className="font-display text-base font-bold text-teal-900">{title}</p>
        {hint && <p className="text-xs text-ink-500">{hint}</p>}
      </div>
    </div>
  );
}

function PresetRows({ presets, values, onChange }: { presets: string[]; values: Record<string, number | null>; onChange: (v: Record<string, number | null>) => void }) {
  const [extra, setExtra] = useState("");
  const all = [...presets, ...Object.keys(values).filter((k) => !presets.includes(k))];
  return (
    <div className="space-y-1.5">
      {all.map((t) => (
        <div key={t} className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-2">
          <span className={cx("text-sm", values[t] ? "font-semibold text-ink-900" : "text-ink-700")}>{t}</span>
          <AmountInput value={values[t] ?? null} onCommit={(v) => onChange({ ...values, [t]: v })} nullable ariaLabel={t} placeholder="—" />
        </div>
      ))}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 pt-1">
        <TextInput value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="بند آخر…" aria-label="اسم بند آخر" />
        <Button
          variant="secondary"
          disabled={!extra.trim()}
          onClick={() => {
            onChange({ ...values, [extra.trim()]: null });
            setExtra("");
          }}
        >
          إضافة
        </Button>
      </div>
    </div>
  );
}

export function RuleField({ label, rule, onChange, currency }: { label: string; rule: SavingRule; onChange: (r: SavingRule) => void; currency: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 min-[400px]:grid-cols-[5.5rem_minmax(0,1fr)_auto]">
      <span className="col-span-2 text-sm font-semibold text-ink-900 min-[400px]:col-span-1">{label}</span>
      <AmountInput value={rule.value} onCommit={(v) => onChange({ ...rule, value: Math.max(0, v ?? 0) })} ariaLabel={`ادخار ${label}`} />
      <Segmented
        value={rule.mode}
        onChange={(mode) => onChange({ ...rule, mode })}
        options={[
          { value: "percent", label: "٪ من الدخل" },
          { value: "amount", label: currencySymbol(currency) },
        ]}
      />
    </div>
  );
}

/** إعدادات البيت: الاسم والعملة ونسب الادخار */
export function SettingsForm({ household, money, onSubmit }: { household: Household; money: (v: number) => string; onSubmit: (h: Household) => void }) {
  const [name, setName] = useState(household.name);
  const [emergency, setEmergency] = useState(household.settings.emergency);
  const [investment, setInvestment] = useState(household.settings.investment);
  return (
    <div className="space-y-4">
      <Field label="اسم الميزانية">
        <TextInput value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="space-y-2">
        <p className="text-xs font-semibold text-ink-700">الادخار من كل دخل</p>
        <RuleField label="الطوارئ" rule={emergency} onChange={setEmergency} currency={household.currency} />
        <RuleField label="الاستثمار" rule={investment} onChange={setInvestment} currency={household.currency} />
        <p className="text-xs text-ink-500">التطبيق يقترح المبلغ كل شهر حسب هذي النسب، وأنت تعدّله وقت التحويل. مثال: 10٪ من {money(10000)} = {money(1000)}.</p>
      </div>
      <Button size="lg" className="w-full" onClick={() => onSubmit({ ...household, name: name.trim() || household.name, settings: { ...household.settings, emergency, investment } })}>
        حفظ
      </Button>
    </div>
  );
}
