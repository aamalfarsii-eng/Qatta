// H6: ملف الجهة (مقاول/مورد) في المشروع. يُحفظ في جدول project_vendors (سحابة فقط).
import { normalizePhone, isValidPhone, toLatinDigits } from "./phone.ts";
import { vendorKey } from "./projectReport.ts";

export type VendorKind = "contractor" | "supplier" | "other";
export const VENDOR_KINDS: Record<VendorKind, string> = { contractor: "مقاول", supplier: "مورد", other: "أخرى" };

export interface Vendor {
  id: string;
  eventId: string;
  name: string;
  kind: VendorKind;
  phone: string | null;
  crNumber: string | null;
  note: string;
  rating: number | null;
}

export interface VendorInput {
  name: string;
  kind: VendorKind;
  phone: string;
  crNumber: string;
  note: string;
  rating: number | null;
}

export type VendorField = "name" | "phone" | "crNumber" | "note";

/** يتحقق من المدخلات ويرجع رسالة عربية أو الحقول الجاهزة للحفظ */
export function checkVendor(input: VendorInput, existing: Vendor[], selfId?: string): { error: string; field: VendorField } | { fields: Omit<Vendor, "id" | "eventId"> } {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (!name) return { error: "اكتب اسم الجهة", field: "name" };
  if (name.length > 120) return { error: "الاسم طويل جدًا", field: "name" };
  if (existing.some((v) => v.id !== selfId && vendorKey(v.name) === vendorKey(name))) return { error: "توجد جهة بنفس الاسم", field: "name" };
  let phone: string | null = null;
  if (input.phone.trim()) {
    phone = normalizePhone(input.phone);
    if (!phone || !isValidPhone(phone)) return { error: "رقم الجوال غير صحيح. اكتبه مثل 0551234567، أو برمز الدولة مثل +971501234567، أو اتركه فارغًا", field: "phone" };
  }
  const cr = toLatinDigits(input.crNumber).trim();
  if (cr.length > 40) return { error: "رقم السجل طويل جدًا", field: "crNumber" };
  const note = input.note.trim();
  if (note.length > 2000) return { error: "الملاحظة طويلة جدًا", field: "note" };
  const rating = input.rating && input.rating >= 1 && input.rating <= 5 ? Math.round(input.rating) : null;
  return { fields: { name, kind: input.kind, phone, crNumber: cr || null, note, rating } };
}

export function vendorFromRow(r: Record<string, unknown>): Vendor {
  const kind = String(r.kind);
  return {
    id: String(r.id),
    eventId: String(r.event_id),
    name: String(r.name),
    kind: kind === "supplier" || kind === "other" ? kind : "contractor",
    phone: r.phone == null ? null : String(r.phone),
    crNumber: r.cr_number == null ? null : String(r.cr_number),
    note: r.note == null ? "" : String(r.note),
    rating: r.rating == null ? null : Number(r.rating),
  };
}

export function vendorToRow(v: Vendor) {
  return { id: v.id, event_id: v.eventId, name: v.name, kind: v.kind, phone: v.phone, cr_number: v.crNumber, note: v.note, rating: v.rating };
}

/** يطابق ملف الجهة مع اسم مكتوب في البنود (نفس قواعد توحيد الإملاء) */
export function findVendor(vendors: Vendor[], name: string | null | undefined): Vendor | null {
  const k = vendorKey(name);
  return k ? vendors.find((v) => vendorKey(v.name) === k) ?? null : null;
}

/** أسماء جهات بالبنود ليس لها ملف بعد */
export function unprofiled(vendors: Vendor[], names: string[]): string[] {
  return names.filter((n) => n.trim() && !findVendor(vendors, n));
}
