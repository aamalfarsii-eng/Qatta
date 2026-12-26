// قواعد إدخال مبلغ البند: الاسترجاع يُكتب موجبًا في النموذج ويُحفظ سالبًا (لوحة أرقام الجوال بلا علامة ناقص).

export function readEntry(stored: number | null | undefined): { amount: number | null; refund: boolean } {
  if (stored == null) return { amount: null, refund: false };
  return { amount: Math.abs(stored), refund: stored < 0 };
}

export function signedAmount(amount: number, refund: boolean): number {
  return refund ? -Math.abs(amount) : amount;
}

/** الفارغ مرفوض دائمًا. الصفر مقبول لبند مجاني له اسم، ولا معنى له في الاسترجاع */
export function amountRejected(amount: number | null, title: string, refund: boolean): boolean {
  if (amount == null || !Number.isFinite(amount) || amount < 0) return true;
  return amount === 0 && (refund || !title.trim());
}

/** المسترجع لم يكن في الخطة: لا نضيف له مخططًا ولا ننقص الخطة، ونحفظ خطة البند إن وُجدت */
export function refundPlan(override: number | null, kept: number | null): number {
  return Math.max(0, override ?? kept ?? 0);
}

/** السداد الجزئي يخص مصروف مشروع مدفوع فقط */
export function partialAllowed(eventType: string, paid: boolean, refund: boolean): boolean {
  return eventType === "project" && paid && !refund;
}
