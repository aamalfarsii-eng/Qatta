"use client";

import { useState } from "react";
import { uuid } from "@/lib/ids";
import type { EventBundle } from "@/types/budget";
import { Button, Card, Field, Select, TextInput } from "../ui";

const TEMPLATES = [
  { name: "متجر صغير", categories: ["بضاعة", "تغليف", "تسويق"], phases: ["تجهيز المنتجات", "التسعير", "الإطلاق"] },
  { name: "تجهيز منزل", categories: ["مواد", "أعمال", "نقل"], phases: ["تحديد الاحتياجات", "الشراء", "التسليم"] },
  { name: "مشروع رقمي", categories: ["تصميم", "تطوير", "اشتراكات"], phases: ["التخطيط", "التنفيذ", "الإطلاق"] },
];

export function ProjectTools({ bundle, onChange }: { bundle: EventBundle; onChange: (bundle: EventBundle) => void }) {
  const [categoryName, setCategoryName] = useState("");
  const [templateName, setTemplateName] = useState("");
  const { event, categories, items } = bundle;
  const template = TEMPLATES.find((option) => option.name === templateName);

  function addCategory(name: string) {
    const title = name.trim();
    if (!title || categories.some((category) => category.name === title)) return;
    const id = uuid();
    onChange({ ...bundle, categories: [...categories, { id, key: `custom-${id}`, name: title, eventId: event.id, allocatedAmount: 0 }] });
    setCategoryName("");
  }

  return (
    <Card className="space-y-4 p-4 sm:p-6">
      <h2 className="font-display text-lg font-bold">بنود المصاريف</h2>
      <Field label="بنود مقترحة">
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
      <p className="text-xs text-ink-500">المراحل والمهام صارت في تبويب «المراحل».</p>
    </Card>
  );
}
