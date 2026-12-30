// فواتير المشروع: كل فاتورة سُجّلت بنودها في المشروع، ومعها أصلها إن أُرفق.
// البنود تحمل علامة الفاتورة في ملاحظتها (receiptMarker)، والأصل سجل توثيق في project_records يبدأ نصه بالعلامة نفسها، فلا ترحيل.
import type { EventBundle, ExpenseItem } from "../types/budget.ts";
import { itemActualBase, money } from "./accounting.ts";
import { normalize, type Bill, type Product } from "./bills.ts";
import { vendorKey } from "./projectReport.ts";

const MARK = /^فاتورة · (\d{4}-[A-Z0-9]{7})(?: #([0-9a-f]{24}))?/;

export function invoiceMark(text: string | null | undefined): { id: string; key: string | null } | null {
  const m = text?.match(MARK);
  return m ? { id: m[1], key: m[2] ?? null } : null;
}

/** سجل كما يصل من project_records */
export interface InvoiceRow { id: string; title: string; body: string; attachment: string | null; updated_at: string }

/** بيانات الفاتورة المحفوظة مع أصلها */
export interface InvoiceInfo { vendor: string; date: string; amount: string; currency: string; ref: string; folder: string; products: Pick<Product, "name" | "price" | "qty" | "serial" | "until">[] }

export const isInvoiceRow = (r: { kind?: string; body: string }) => (r.kind ?? "proof") === "proof" && !!invoiceMark(r.body.replace(/^أُزيلت · /, ""));
/** لا حذف لسجلات المشروع، فالإزالة تعلّم السجل فلا يظهر */
export const removedBody = (body: string) => "أُزيلت · " + body;

export function invoiceBody(marker: string, bill: Partial<Bill>): string {
  const info: InvoiceInfo = {
    vendor: (bill.vendor ?? "").slice(0, 160), date: bill.date ?? "", amount: bill.amount ?? "", currency: bill.currency ?? "", ref: (bill.ref ?? "").slice(0, 120), folder: (bill.folder ?? "").slice(0, 200),
    products: (bill.products ?? []).filter((p) => p.name).map((p) => ({ name: p.name.slice(0, 200), price: p.price ?? "", qty: p.qty ?? "", serial: p.serial.slice(0, 80), until: p.until })),
  };
  const write = () => marker + "\n" + JSON.stringify(info);
  // حد النص في القاعدة 8000 حرف
  while (write().length > 7900 && info.products.length) info.products.pop();
  return write();
}

export function readInvoice(body: string): InvoiceInfo | null {
  try {
    const x = JSON.parse(body.slice(body.indexOf("\n") + 1));
    const s = (v: unknown) => (typeof v === "string" ? v : "");
    if (!x || typeof x !== "object") return null;
    return {
      vendor: s(x.vendor), date: s(x.date), amount: s(x.amount), currency: s(x.currency), ref: s(x.ref), folder: s(x.folder),
      products: (Array.isArray(x.products) ? x.products : []).filter((p: unknown) => !!p && typeof p === "object").map((p: Record<string, unknown>) => ({ name: s(p.name), price: s(p.price), qty: s(p.qty), serial: s(p.serial), until: s(p.until) })),
    };
  } catch {
    return null;
  }
}

export interface ProjectInvoice {
  /** رقم الفاتورة الداخلي، وعلامتها كاملة لربط الأصل */
  id: string;
  marker: string;
  vendor: string;
  date: string | null;
  /** مجموع بنودها في المشروع بعملته */
  total: number;
  items: ExpenseItem[];
  row: InvoiceRow | null;
  info: InvoiceInfo | null;
}

export function projectInvoices(bundle: EventBundle, rows: InvoiceRow[] = []): ProjectInvoice[] {
  const cur = bundle.event.baseCurrency;
  const out: ProjectInvoice[] = [];
  const byId = new Map<string, ProjectInvoice>(), byKey = new Map<string, ProjectInvoice>();
  const slot = (text: string) => {
    const m = invoiceMark(text);
    if (!m) return null;
    // الفاتورة نفسها قد تدخل من جهازين برقمين مختلفين، وبصمتها واحدة
    let inv = byId.get(m.id) ?? (m.key ? byKey.get(m.key) : undefined);
    if (!inv) {
      inv = { id: m.id, marker: text.match(MARK)![0], vendor: "", date: null, total: 0, items: [], row: null, info: null };
      out.push(inv);
    }
    byId.set(m.id, inv);
    if (m.key) byKey.set(m.key, inv);
    return inv;
  };
  for (const i of bundle.items) slot(i.notes ?? "")?.items.push(i);
  for (const r of rows) {
    const inv = slot(r.body);
    if (!inv || (inv.row?.attachment && inv.row.updated_at >= r.updated_at)) continue;
    inv.row = r;
    inv.info = readInvoice(r.body);
  }
  const { sum } = money(cur);
  for (const v of out) {
    v.total = sum(v.items.map((i) => itemActualBase(i, cur) ?? 0));
    v.vendor = v.items.find((i) => i.vendor?.trim())?.vendor?.trim() || v.info?.vendor || "";
    v.date = v.items.find((i) => i.dueDate)?.dueDate ?? (v.info?.date || null);
  }
  return out.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.vendor.localeCompare(b.vendor, "ar"));
}

/** أسماء بنودها في سطر، دون تكرار اسم المتجر */
export function invoiceWhat(v: ProjectInvoice): string {
  const names = v.items.map((i) => i.title).filter((x) => x && x !== v.vendor);
  return (names.length ? names : v.info?.products.map((p) => p.name).filter(Boolean) ?? []).join("، ").slice(0, 200);
}

export function searchInvoices(list: ProjectInvoice[], q: string, phases: { id: string; title: string }[] = []): ProjectInvoice[] {
  const want = normalize(q);
  if (!want) return list;
  return list.filter((v) =>
    [v.vendor, v.date, String(v.total), v.info?.ref, v.info?.amount, v.info?.folder, ...v.items.flatMap((i) => [i.title, phases.find((p) => p.id === i.phaseId)?.title]), ...(v.info?.products.flatMap((p) => [p.name, p.serial]) ?? [])].some((s) => s && normalize(s).includes(want)),
  );
}

export type InvoiceGrouping = "month" | "phase" | "vendor";
export interface InvoiceGroup { key: string; total: number; rows: { inv: ProjectInvoice; amount: number }[] }

/** الفاتورة الموزعة على مرحلتين تظهر في كل مرحلة بنصيبها منها فقط */
export function groupInvoices(list: ProjectInvoice[], by: InvoiceGrouping, currency: string, phaseIds: string[] = []): InvoiceGroup[] {
  const { sum } = money(currency);
  const groups = new Map<string, InvoiceGroup>();
  const put = (key: string, inv: ProjectInvoice, amount: number) => {
    const g = groups.get(key) ?? { key, total: 0, rows: [] };
    g.rows.push({ inv, amount });
    groups.set(key, g);
  };
  for (const v of list) {
    if (by === "month") put((v.date ?? "").slice(0, 7), v, v.total);
    else if (by === "vendor") put(vendorKey(v.vendor), v, v.total);
    else {
      const parts = new Map<string, number[]>();
      for (const i of v.items) {
        const k = i.phaseId && phaseIds.includes(i.phaseId) ? i.phaseId : "";
        parts.set(k, [...(parts.get(k) ?? []), itemActualBase(i, currency) ?? 0]);
      }
      if (!parts.size) parts.set("", [0]);
      for (const [k, xs] of parts) put(k, v, sum(xs));
    }
  }
  const out = [...groups.values()];
  for (const g of out) g.total = sum(g.rows.map((r) => r.amount));
  if (by === "month") return out.sort((a, b) => b.key.localeCompare(a.key));
  if (by === "vendor") return out.sort((a, b) => b.total - a.total);
  const at = (k: string) => (k ? phaseIds.indexOf(k) : phaseIds.length);
  return out.sort((a, b) => at(a.key) - at(b.key));
}
