// تصدير جدول عام: CSV يفتح في Excel، وصفحة جاهزة للطباعة أو الحفظ PDF.

/** يمنع تفسير الخلية كمعادلة في Excel (حقن CSV) ويهرّب الفواصل والأسطر */
export function csvCell(v: string | number): string {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function tableCsv(head: string[], rows: (string | number)[][]): string {
  return "\uFEFF" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}

const esc = (s: string | number) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function tablePrintHtml(o: { title: string; subtitle?: string; head: string[]; rows: (string | number)[][]; foot?: (string | number)[]; lang?: "ar" | "en" }): string {
  const lang = o.lang ?? "ar";
  const dir = lang === "ar" ? "rtl" : "ltr";
  const tr = (r: (string | number)[], tag = "td") => `<tr>${r.map((c) => `<${tag}>${esc(c)}</${tag}>`).join("")}</tr>`;
  return `<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><title>${esc(o.title)}</title>
<style>@page{size:A4;margin:14mm}body{font-family:"IBM Plex Sans Arabic",Tahoma,system-ui,sans-serif;color:#13233a;margin:0}
h1{font-size:18px;margin:0 0 4px}p{margin:0 0 12px;color:#5b6b80;font-size:12px}table{width:100%;border-collapse:collapse;font-size:12px}
th,td{border:1px solid #d9e0ea;padding:6px 8px;text-align:start}th{background:#eef3f8}tfoot td{font-weight:700;background:#f7f9fc}
td{font-variant-numeric:tabular-nums}</style></head><body><h1>${esc(o.title)}</h1>${o.subtitle ? `<p>${esc(o.subtitle)}</p>` : ""}
<table><thead>${tr(o.head, "th")}</thead><tbody>${o.rows.map((r) => tr(r)).join("")}</tbody>${o.foot ? `<tfoot>${tr(o.foot)}</tfoot>` : ""}</table></body></html>`;
}

/** يفتح نافذة الطباعة (ومنها حفظ PDF)، وإذا مُنعت النوافذ يطبع من إطار مخفي */
export function printHtml(html: string): void {
  const w = window.open("", "_blank");
  if (w) {
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 350);
    return;
  }
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;width:0;height:0;border:0";
  f.srcdoc = html;
  f.onload = () => {
    f.contentWindow?.print();
    setTimeout(() => f.remove(), 60000);
  };
  document.body.appendChild(f);
}

export function downloadText(text: string, name: string, type = "text/csv;charset=utf-8"): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  // أسماء الملفات: نحذف الرموز الممنوعة في أنظمة الملفات
  a.download = name.replace(/[\\/:*?"<>|]+/g, "-");
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
