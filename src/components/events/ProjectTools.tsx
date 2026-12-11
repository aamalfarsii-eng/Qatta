"use client";

import { useState } from "react";
import { uuid } from "@/lib/ids";
import { itemActualBase, itemPlannedBase } from "@/lib/accounting";
import { formatMoney } from "@/lib/format";
import type { EventBundle, ProjectPhase } from "@/types/budget";
import { Button, Card, Field, Select, TextInput } from "../ui";

const STATUS = { pending: "لم تبدأ", active: "تحت الإجراء", done: "انتهت" };
const TEMPLATES = [
  { name: "متجر صغير", categories: ["بضاعة", "تغليف", "تسويق"], phases: ["تجهيز المنتجات", "التسعير", "الإطلاق"] },
  { name: "تجهيز منزل", categories: ["مواد", "أعمال", "نقل"], phases: ["تحديد الاحتياجات", "الشراء", "التسليم"] },
  { name: "مشروع رقمي", categories: ["تصميم", "تطوير", "اشتراكات"], phases: ["التخطيط", "التنفيذ", "الإطلاق"] },
];

export function ProjectTools({ bundle, onChange }: { bundle: EventBundle; onChange: (bundle: EventBundle) => void }) {
  const [categoryName, setCategoryName] = useState("");
  const [phaseName, setPhaseName] = useState("");
  const [showPhases, setShowPhases] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const { event, categories, items } = bundle;
  const phases = event.phases ?? [];
  const template = TEMPLATES.find((option) => option.name === templateName);

  function addCategory(name: string) {
    const title = name.trim();
    if (!title || categories.some((category) => category.name === title)) return;
    const id = uuid();
    onChange({ ...bundle, categories: [...categories, { id, key: `custom-${id}`, name: title, eventId: event.id, allocatedAmount: 0 }] });
    setCategoryName("");
  }

  function updatePhases(next: ProjectPhase[], nextItems = items) {
    onChange({ ...bundle, event: { ...event, phases: next }, items: nextItems });
  }

  function addPhase(name: string) {
    const title = name.trim();
    if (!title || phases.some((phase) => phase.title === title)) return;
    updatePhases([...phases, { id: uuid(), title, status: "pending" }]);
    setPhaseName("");
  }

  return (
    <Card className="space-y-4 p-4 sm:p-6">
      <h2 className="font-display text-lg font-bold">تنظيم المشروع</h2>
      <Field label="قوالب مقترحة">
        <Select value={templateName} onChange={(change) => setTemplateName(change.target.value)}>
          <option value="">اختر قالبًا أو أضف بنودك بنفسك</option>
          {TEMPLATES.map(({ name }) => <option key={name}>{name}</option>)}
        </Select>
      </Field>
      {template && <div className="flex flex-wrap gap-2">
        {template.categories.map((title) => <Button key={title} size="sm" variant="secondary" disabled={categories.some((category) => category.name === title)} onClick={() => addCategory(title)}>+ {title}</Button>)}
      </div>}
      <details>
        <summary className="cursor-pointer font-semibold">البنود الرئيسية</summary>
        <ul className="mt-3 space-y-2">
          {categories.map((category) => (
            <li key={category.id} className="flex items-center gap-2">
              <TextInput key={category.name} className="min-w-0 flex-1" aria-label={`اسم البند ${category.name}`} defaultValue={category.name} onBlur={(change) => {
                const title = change.currentTarget.value.trim();
                if (!title || categories.some((item) => item.id !== category.id && item.name === title)) {
                  change.currentTarget.value = category.name;
                } else if (title !== category.name) {
                  onChange({ ...bundle, categories: categories.map((item) => item.id === category.id ? { ...item, name: title } : item) });
                }
              }} />
              <Button size="sm" variant="ghost" aria-label={`إزالة ${category.name}`} disabled={categories.length === 1 || items.some((item) => item.categoryKey === category.key)} onClick={() => onChange({ ...bundle, categories: categories.filter((item) => item.id !== category.id) })}>إزالة</Button>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-ink-500">انقل مصاريف البند قبل إزالته.</p>
        <form className="mt-3 flex gap-2" onSubmit={(submit) => { submit.preventDefault(); addCategory(categoryName); }}>
          <TextInput className="min-w-0 flex-1" aria-label="بند رئيسي جديد" value={categoryName} onChange={(change) => setCategoryName(change.target.value)} placeholder="اسم البند الرئيسي" />
          <Button type="submit" disabled={!categoryName.trim()}>إضافة</Button>
        </form>
      </details>
      {showPhases || phases.length > 0 ? (
        <section className="space-y-3 border-t border-sand-200 pt-4" aria-label="المراحل">
          <h3 className="font-bold">المراحل</h3>
          <ol className="space-y-4 border-s border-sand-200 ps-4">
            {phases.map((phase, index) => {
              const expenses = items.filter((item) => item.phaseId === phase.id);
              const planned = expenses.reduce((sum, item) => sum + itemPlannedBase(item), 0);
              const actual = expenses.reduce((sum, item) => sum + (itemActualBase(item) ?? 0), 0);
              return (
                <li key={phase.id} className="relative space-y-1">
                  <span className="absolute -start-[21px] top-4 size-2.5 rounded-full bg-teal-600" aria-hidden />
                  <div className="flex flex-wrap items-center gap-2">
                    <TextInput key={phase.title} className="min-w-28 flex-1" aria-label="اسم المرحلة" defaultValue={phase.title} onBlur={(change) => {
                      const title = change.currentTarget.value.trim();
                      if (!title) change.currentTarget.value = phase.title;
                      else if (title !== phase.title) updatePhases(phases.map((item) => item.id === phase.id ? { ...item, title } : item));
                    }} />
                    <Select className="w-auto" aria-label={`حالة ${phase.title}`} value={phase.status} onChange={(change) => updatePhases(phases.map((item) => item.id === phase.id ? { ...item, status: change.target.value as ProjectPhase["status"] } : item))}>
                      {Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </Select>
                    <Button size="sm" variant="ghost" disabled={index === 0} aria-label={`تقديم ${phase.title}`} onClick={() => {
                      const reordered = [...phases];
                      [reordered[index - 1], reordered[index]] = [reordered[index], reordered[index - 1]];
                      updatePhases(reordered);
                    }}>↑</Button>
                    <Button size="sm" variant="ghost" onClick={() => updatePhases(phases.filter((item) => item.id !== phase.id), items.map((item) => item.phaseId === phase.id ? { ...item, phaseId: null } : item))}>إزالة</Button>
                  </div>
                  <p className="text-xs text-ink-500">المخطط {formatMoney(planned, event.baseCurrency)} · المدفوع {formatMoney(actual, event.baseCurrency)}</p>
                </li>
              );
            })}
          </ol>
          {template && <div className="flex flex-wrap gap-2">
            {template.phases.map((title) => <Button key={title} size="sm" variant="secondary" disabled={phases.some((phase) => phase.title === title)} onClick={() => addPhase(title)}>+ {title}</Button>)}
          </div>}
          <form className="flex gap-2" onSubmit={(submit) => { submit.preventDefault(); addPhase(phaseName); }}>
            <TextInput className="min-w-0 flex-1" aria-label="مرحلة جديدة" value={phaseName} onChange={(change) => setPhaseName(change.target.value)} placeholder="اسم المرحلة" />
            <Button type="submit" disabled={!phaseName.trim()}>إضافة</Button>
          </form>
        </section>
      ) : <Button variant="secondary" onClick={() => setShowPhases(true)}>إضافة مراحل</Button>}
    </Card>
  );
}
