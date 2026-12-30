// أصول فواتير المشروع: ملف في حاوية project-docs الخاصة وسجل يربطه بالفاتورة. يقرؤهما من يدير المشروع فقط (RLS).
import { getSupabase } from "./supabase";
import { uuid } from "./ids";
import { localDay, type Bill } from "./bills";
import { invoiceBody, invoiceMark, isInvoiceRow, removedBody, type InvoiceRow } from "./projectInvoices";

export const INVOICES_CHANGED = "project-invoices";
const COLS = "id,title,body,attachment,updated_at";
const EXT: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function loadInvoiceRows(eventId: string): Promise<InvoiceRow[]> {
  const db = getSupabase();
  if (!db) return [];
  const out: InvoiceRow[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await db.from("project_records").select(COLS).eq("event_id", eventId).eq("kind", "proof").like("body", "فاتورة · %").order("id").range(from, from + 499);
    if (error) throw error;
    out.push(...(data as InvoiceRow[]).filter(isInvoiceRow));
    if (data.length < 500) return out;
  }
}

/** يرفع الأصل ويربطه بالفاتورة. الفاتورة التي لها أصل يُستبدل أصلها فقط لو طلبت ذلك */
export async function attachInvoice(eventId: string, marker: string, bill: Partial<Bill>, file: Blob, opts: { replace?: boolean; warranty?: boolean } = {}): Promise<void> {
  const db = getSupabase();
  const mark = invoiceMark(marker);
  if (!db || !mark) throw Error("unavailable");
  const ext = EXT[file.type];
  if (!ext || !file.size || file.size > 10485760) throw Error("اختر صورة أو PDF بحد أقصى 10 ميجابايت.");
  const rows = await loadInvoiceRows(eventId);
  const prior = rows.find((r) => { const m = invoiceMark(r.body); return m?.id === mark.id || (!!mark.key && m?.key === mark.key); });
  if (prior?.attachment && !opts.replace) return;
  const attachment = eventId + "/" + uuid() + "." + ext;
  const up = await db.storage.from("project-docs").upload(attachment, file, { contentType: file.type });
  if (up.error) throw up.error;
  if (prior) {
    const { data, error } = await db.from("project_records").update({ attachment }).eq("id", prior.id).eq("updated_at", prior.updated_at).select("id").maybeSingle();
    if (error || !data) throw error ?? Error("changed");
  } else {
    // ضمان أقرب منتج يدخل تنبيهات المشروع فقط لو لم تُحفظ الفاتورة في «فواتيري»، حتى لا يتكرر التنبيه
    const until = opts.warranty ? (bill.products ?? []).map((p) => p.until).filter((d) => d && d >= localDay()).sort()[0] : undefined;
    const { error } = await db.from("project_records").insert({ id: uuid(), event_id: eventId, kind: "proof", title: ("فاتورة · " + (bill.vendor?.trim() || "بدون اسم")).slice(0, 180), contractor: bill.vendor?.trim().slice(0, 160) || null, body: invoiceBody(marker, bill), warranty: until ?? null, attachment });
    if (error) throw error;
  }
  window.dispatchEvent(new CustomEvent(INVOICES_CHANGED, { detail: eventId }));
}

export async function openInvoiceFile(eventId: string, path: string): Promise<Blob> {
  const db = getSupabase();
  if (!db || !path.startsWith(eventId + "/")) throw Error("unavailable");
  const { data, error } = await db.storage.from("project-docs").download(path);
  if (error || !data) throw error ?? Error("missing");
  const ext = path.split(".").pop();
  const type = Object.keys(EXT).find((k) => EXT[k] === ext);
  return type && data.type !== type ? new Blob([data], { type }) : data;
}

/** إزالة سجل فاتورة لم تبق لها بنود */
export async function dropInvoice(eventId: string, row: InvoiceRow): Promise<void> {
  const db = getSupabase();
  const { data, error } = await db!.from("project_records").update({ body: removedBody(row.body).slice(0, 8000), warranty: null }).eq("id", row.id).eq("updated_at", row.updated_at).select("id").maybeSingle();
  if (error || !data) throw error ?? Error("changed");
  window.dispatchEvent(new CustomEvent(INVOICES_CHANGED, { detail: eventId }));
}
