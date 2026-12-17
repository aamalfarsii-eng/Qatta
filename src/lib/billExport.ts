import type { Bill } from "./bills.ts";

/** أقرب ضمان لم ينته في الفاتورة (أو فارغ) */
function nextWarranty(b: Bill, today: string): string {
  return b.products.map((p) => p.until).filter((d) => d && d >= today).sort()[0] ?? "";
}

const HEAD = ["رقم الأرشيف", "المتجر", "التاريخ", "المبلغ", "العملة", "المنتجات", "أقرب ضمان", "رقم الفاتورة", "مكان الورقة", "ملاحظات"];

function row(b: Bill, today: string): string[] {
  return [
    b.paper || b.id,
    b.vendor,
    b.date,
    b.amount,
    b.currency,
    b.products.map((p) => p.name).filter(Boolean).join(" | "),
    nextWarranty(b, today),
    b.ref,
    b.folder,
    b.notes,
  ];
}

/** يمنع تفسير الخلية كمعادلة في Excel (حقن CSV) ويهرّب الفواصل والأسطر */
function cell(v: string): string {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** ملف CSV يفتح في Excel بالعربي صحيح (BOM + UTF-8) */
export function billsCsv(bills: Bill[], today: string): string {
  const lines = [HEAD, ...bills.map((b) => row(b, today))].map((r) => r.map(cell).join(","));
  return "\uFEFF" + lines.join("\r\n");
}

const esc = (s: string) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** صفحة جدول جاهزة للطباعة أو الحفظ PDF */
export function billsPrintHtml(bills: Bill[], today: string, title = "فواتيري"): string {
  const totals = new Map<string, number>();
  for (const b of bills) totals.set(b.currency, (totals.get(b.currency) ?? 0) + (Number(b.amount) || 0));
  const sum = [...totals].map(([c, n]) => `${n.toLocaleString("en-US", { maximumFractionDigits: 3 })} ${esc(c)}`).join(" · ");
  const body = bills
    .map((b) => `<tr><td>${esc(b.paper || b.id)}</td><td>${esc(b.vendor)}</td><td>${esc(b.date)}</td><td class="n">${esc(b.amount)} ${esc(b.currency)}</td><td>${esc(b.products.map((p) => p.name).join("، "))}</td><td>${esc(nextWarranty(b, today))}</td></tr>`)
    .join("");
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)} ${esc(today)}</title>
<style>body{font-family:"IBM Plex Sans Arabic",Tahoma,sans-serif;margin:24px;color:#111}h1{font-size:20px;margin:0 0 4px}p{margin:0 0 16px;color:#555;font-size:12px}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #ccd;padding:6px 8px;text-align:right;vertical-align:top}th{background:#eef3f8}.n{direction:ltr;text-align:left;white-space:nowrap}
tfoot td{font-weight:700;background:#f7f7f7}@page{size:A4;margin:14mm}</style></head><body>
<h1>${esc(title)}</h1><p>عدد الفواتير: ${bills.length} · صادر ${esc(today)}</p>
<table><thead><tr><th>الأرشيف</th><th>المتجر</th><th>التاريخ</th><th>المبلغ</th><th>المنتجات</th><th>أقرب ضمان</th></tr></thead><tbody>${body}</tbody>
<tfoot><tr><td colspan="3">الإجمالي</td><td class="n" colspan="3">${sum}</td></tr></tfoot></table></body></html>`;
}
