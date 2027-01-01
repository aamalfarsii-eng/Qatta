// فواتير التجربة قبل التسجيل: أرشيف محلي منفصل بفواتير نموذجية، يُمسح مع الخروج من التجربة
import { commit, list, localDay, openArchive, expiry, type Bill } from "./bills.ts";

export const demoBillsOwner = (profileId: string) => "demo-" + profileId;

const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return localDay(d); };

export async function seedDemoBills(owner: string): Promise<void> {
  const db = await openArchive(owner);
  try {
    if ((await list(db)).length) return;
    const bill = (id: string, vendor: string, amount: string, date: string, folder: string, products: Bill["products"]): Bill =>
      ({ id, vendor, ref: "", date, amount, currency: "SAR", folder, notes: "", products, filename: "", updated: Date.now() });
    const phone = day(-120);
    await commit(db, [
      { bill: bill("demo-1", "متجر الإلكترونيات (مثال)", "3499", phone, "أجهزة", [{ name: "جوال", price: "3499", qty: "1", serial: "", until: expiry(phone, 24) }]) },
      { bill: bill("demo-2", "سوق الحي (مثال)", "286.50", day(-3), "مقاضي", [{ name: "خضار وفواكه", price: "96.50", qty: "1", serial: "", until: "" }, { name: "لحم", price: "190", qty: "1", serial: "", until: "" }]) },
      { bill: bill("demo-3", "محل الأدوات (مثال)", "740", day(-40), "البيت", [{ name: "مكيف شباك", price: "740", qty: "1", serial: "", until: expiry(day(-40), 12) }]) },
    ], "add");
  } finally {
    db.close();
  }
}

export function clearDemoBills(owner: string): void {
  try { indexedDB.deleteDatabase("hasba-bills-v1:" + owner); } catch { /* */ }
}
