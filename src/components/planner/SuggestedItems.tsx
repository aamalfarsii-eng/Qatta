"use client";

// ما أضافه المساعد للميزانية: يراجعه المستخدم هنا، يعدّله أو يلغيه بندًا بندًا أو كله

import { useState } from "react";
import type { EventBundle, ExpenseItem } from "@/types/budget";
import { CATEGORY_ICONS } from "@/types/budget";
import { itemPlannedBase, money } from "@/lib/accounting";
import { ask } from "@/lib/dialog";
import { formatMoney } from "@/lib/format";
import { awaitsBooking, kindForItem } from "@/lib/bookings";
import { canCancelSuggested, suggestedItems } from "@/lib/suggested";
import { Button, Card, SectionTitle } from "../ui";
import { Glyph } from "../Icon";

export function SuggestedItems({ bundle, onCancel, onEdit, onBook }: { bundle: EventBundle; onBook: (item: ExpenseItem) => void; onCancel: (ids: string[]) => void; onEdit: (item: ExpenseItem) => void }) {
  const [all, setAll] = useState(false);
  const cur = bundle.event.baseCurrency;
  const list = suggestedItems(bundle);
  if (!list.length) return null;
  const open = list.filter((i) => canCancelSuggested(bundle, i));
  const sum = money(cur).sum(open.map((i) => itemPlannedBase(i, cur)));
  const shown = all ? list : list.slice(0, 5);
  return (
    <Card className="p-4">
      <SectionTitle hint="إذا حجزت بندًا اضغط «حجزته» وأرفق التأكيد، فيصير حجزًا بسعره الحقيقي.">{`أضافها المساعد لميزانيتك (${list.length})`}</SectionTitle>
      <ul className="divide-y divide-sand-100">
        {shown.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
            <Glyph e={CATEGORY_ICONS[i.categoryKey]} size={18} />
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold text-ink-900" translate="no">{i.title}</p>
              <p className="num text-xs text-ink-500">{formatMoney(itemPlannedBase(i, cur), cur)}</p>
            </div>
            <div className="flex w-full flex-wrap items-center justify-end gap-2">
            {kindForItem(i) && awaitsBooking(i, bundle.event.bookings ?? []) && <Button size="sm" variant="secondary" className="min-h-11" onClick={() => onBook(i)}>حجزته</Button>}
            <Button size="sm" variant="ghost" className="min-h-11" onClick={() => onEdit(i)}>تعديل</Button>
            {canCancelSuggested(bundle, i) ? (
              <Button size="sm" variant="danger" className="min-h-11" onClick={() => onCancel([i.id])}>إلغاء البند</Button>
            ) : (
              <span className="text-xs font-semibold text-ink-500">محجوز أو مدفوع</span>
            )}
            </div>
          </li>
        ))}
      </ul>
      {list.length > 5 && (
        <button type="button" className="min-h-11 text-sm font-semibold text-teal-700" onClick={() => setAll(!all)}>
          {all ? "أقل" : `عرض الكل (${list.length})`}
        </button>
      )}
      {open.length > 1 && (
        <Button
          variant="secondary"
          className="mt-2 w-full"
          onClick={async () => {
            if (await ask(`إلغاء ${open.length} بنود مقترحة بمجموع ${formatMoney(sum, cur)}؟ البنود المحجوزة أو المدفوعة لا تتأثر.`, { ok: "إلغاء التوزيع", cancel: "رجوع", danger: true })) onCancel(open.map((i) => i.id));
          }}
        >
          إلغاء التوزيع المقترح كله
        </Button>
      )}
    </Card>
  );
}
