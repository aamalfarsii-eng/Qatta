"use client";
import { ask, askText, tell } from "@/lib/dialog";

import type { BudgetEvent, EventBundle, EventType } from "@/types/budget";
import { EVENT_TYPE_ICONS, EVENT_TYPE_LABELS, SUPPORTED_CURRENCIES } from "@/types/budget";
import {toBase} from "@/lib/accounting";
import { hasBuild, startIncome, stopIncome } from "@/lib/income";
import {parseAmountInput} from "@/lib/format";
import { AmountInput, Button, Card, Field, SectionTitle, Segmented, Select, TextInput, Toggle } from "../ui";

export function EventSettings({
  bundle,
  canDelete,
  onChange,
  onDelete,
  onAddPhases,
}: {
  bundle: EventBundle;
  canDelete: boolean;
  onChange: (b: EventBundle) => void;
  onDelete: () => void;
  /** المشروع القائم بلا مراحل: يفتح صفحة البناء */
  onAddPhases: () => void;
}) {
  const { event } = bundle;
  const project = event.type === "project";
  const set = (patch: Partial<BudgetEvent>) => onChange({ ...bundle, event: { ...event, ...patch } });

  const changeBase = async (base: string) => {
    if (base === event.baseCurrency) return;
    const factor=parseAmountInput((await askText("قيمة وحدة "+event.baseCurrency+" بعملة "+base+" لإعادة حساب الميزانية والبنود، استخدم نقطة للكسر"))||"");
    if(!factor||factor<=0||!Number.isFinite(factor))return;
    if(!(await ask("سيتم تحويل الميزانية والتصنيفات والتسويات بما فيها الشهور المغلقة، وتحديث أسعار صرف البنود. متابعة؟")))return;
    onChange({
      ...bundle,
      event: { ...event, baseCurrency: base,totalBudget:toBase(event.totalBudget,factor,base) },
      settlements:bundle.settlements.map(t=>({...t,amount:toBase(t.amount,factor,base)})),
      categories:bundle.categories.map(c=>({...c,allocatedAmount:toBase(c.allocatedAmount,factor,base)})),
      items: bundle.items.map((i) => ({ ...i, exchangeRate: i.currency===base?1:i.exchangeRate*factor })),
      ...(bundle.income ? { income: bundle.income.map((i) => ({ ...i, exchangeRate: i.currency===base?1:i.exchangeRate*factor })) } : {}),
    });
  };

  return (
    <Card className="p-4">
      <SectionTitle hint="كل تعديل هنا ينحفظ تلقائيًا، وما يحتاج زر حفظ">{project ? "إعدادات المشروع" : "إعدادات الحدث"}</SectionTitle>
      <div className="space-y-4">
        <Field label={project ? "اسم المشروع" : "اسم الحدث"}>
          <TextInput value={event.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        {/* القطة الشهرية والمشروع لهما بيانات خاصة (شهور ومراحل) فلا يُحوَّلان من وإلى غيرهما */}
        {!project && event.type !== "monthly" && <Field label="النوع">
          <Select value={event.type} onChange={(e) => set({ type: e.target.value as EventType })}>
            {(Object.keys(EVENT_TYPE_LABELS) as EventType[]).filter((type) => type !== "project" && type !== "monthly").map((t) => (
              <option key={t} value={t}>
                {EVENT_TYPE_ICONS[t]} {EVENT_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>}
        {project && (
          <Toggle checked={!!bundle.income} label="مشروع قائم: دخل ومصاريف" hint="للمشروع اللي يشتغل وله دخل. مراحله ومصاريفه السابقة تبقى كما هي."
            onChange={(on) => {
              if (on) return onChange(startIncome(bundle));
              if (bundle.income?.length) return void tell("في المشروع دخل مسجل. احذف سجلات الدخل أولًا ثم أوقف الخيار.");
              onChange(stopIncome(bundle));
            }} />
        )}
        {!!bundle.income && !hasBuild(bundle) && (
          <Button variant="secondary" className="w-full" onClick={onAddPhases}>عندي بناء أو تجديد: أضف مراحله</Button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="تاريخ البداية">
            <TextInput type="date" value={event.startDate ?? ""} onChange={(e) => set({ startDate: e.target.value || null })} />
          </Field>
          <Field label="تاريخ النهاية">
            <TextInput type="date" value={event.endDate ?? ""} min={event.startDate ?? undefined} onChange={(e) => set({ endDate: e.target.value || null })} />
          </Field>
        </div>
        <Field group label="نمط الميزانية" hint={event.budgetMode === "top_down" ? "المخطط = الميزانية الكلية، والبنود تُقارن بها" : "المخطط = مجموع البنود المخططة"}>
          <Segmented
            value={event.budgetMode}
            onChange={(v) => set({ budgetMode: v })}
            options={[
              { value: "bottom_up", label: "تجميع من البنود" },
              { value: "top_down", label: "ميزانية كلية أولاً" },
            ]}
          />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          {event.budgetMode === "top_down" && (
            <Field label="الميزانية الكلية">
              <AmountInput value={event.totalBudget} onCommit={(v) => set({ totalBudget: v ?? 0 })} />
            </Field>
          )}
          <Field label="احتياطي %">
            <AmountInput value={event.contingencyPercent} onCommit={(v) => set({ contingencyPercent: Math.min(100, Math.max(0, v ?? 0)) })} />
          </Field>
          <Field label="العملة الأساسية">
            <Select value={event.baseCurrency} onChange={(e) => changeBase(e.target.value)}>
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
        </div>
        {canDelete && (
          <Button
            variant="danger"
            className="w-full"
            onClick={async () => {
              if ((await ask(`حذف «${event.name}» نهائياً مع كل بنوده؟`))) onDelete();
            }}
          >
            {project ? "حذف المشروع" : "حذف الحدث"}
          </Button>
        )}
      </div>
    </Card>
  );
}

