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

type Row = (string | number)[];
export function tablePrintHtml(o: { title: string; subtitle?: string; head: string[]; rows: Row[]; foot?: Row; lang?: "ar" | "en" }): string {
  return sectionsPrintHtml({ ...o, sections: [{ rows: o.rows, foot: o.foot }] });
}

/** عدة جداول بنفس الأعمدة، لكل قسم عنوانه ومجموعه */
export function sectionsPrintHtml(o: { title: string; subtitle?: string; head: string[]; sections: { title?: string; rows: Row[]; foot?: Row }[]; total?: string; lang?: "ar" | "en" }): string {
  const lang = o.lang ?? "ar";
  const dir = lang === "ar" ? "rtl" : "ltr";
  // data-label: اسم العمود لكل خلية، عشان الجوال يعرض كل صف كبطاقة مقروءة بدل جدول عريض
  const tr = (r: (string | number)[], tag = "td") =>
    `<tr>${r.map((c, i) => `<${tag}${tag === "td" ? ` data-label="${esc(o.head[i] ?? "")}"` : ""}>${esc(c)}</${tag}>`).join("")}</tr>`;
  return `<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="only light"><title>${esc(o.title)}</title>
<style>@page{size:A4;margin:14mm}:root{color-scheme:only light}html,body{background:#fff;color:#13233a}
body{font-family:"IBM Plex Sans Arabic",Tahoma,system-ui,sans-serif;margin:0;padding:16px;line-height:1.6}
h1{font-size:19px;margin:0 0 4px;color:#0f2d4a}h2{font-size:15px;margin:20px 0 6px;color:#0f2d4a;break-after:avoid}.total{margin-top:16px;font-weight:700;font-size:15px;color:#0f2d4a}p{margin:0 0 14px;color:#4a5a6e;font-size:13px}
table{width:100%;border-collapse:collapse;font-size:13px;background:#fff}
th,td{border:1px solid #d9e0ea;padding:7px 9px;text-align:start;color:#13233a;background:#fff;vertical-align:top}
th{background:#eef3f8;font-weight:700}tfoot td{font-weight:700;background:#f4f7fb}td{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
@media screen and (max-width:640px){body{padding:12px}thead{display:none}table,tbody,tfoot,tr,td{display:block;width:100%}
tr{border:1px solid #d9e0ea;border-radius:14px;margin:0 0 10px;padding:4px 12px;background:#fff;box-sizing:border-box}
td{border:0;border-bottom:1px solid #eef2f7;display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:7px 0;text-align:end;box-sizing:border-box}
td:last-child{border-bottom:0}td::before{content:attr(data-label);color:#5b6b80;font-weight:600;text-align:start;flex-shrink:0;max-width:45%}
td:empty::after{content:"—";color:#9aa7b6}tfoot tr{background:#f4f7fb}}
@media print{body{padding:0}}</style></head><body><h1>${esc(o.title)}</h1>${o.subtitle ? `<p>${esc(o.subtitle)}</p>` : ""}
${o.sections.map((x) => `${x.title ? `<h2>${esc(x.title)}</h2>` : ""}<table><thead>${tr(o.head, "th")}</thead><tbody>${x.rows.map((r) => tr(r)).join("")}</tbody>${x.foot ? `<tfoot>${tr(x.foot)}</tfoot>` : ""}</table>`).join("")}${o.total ? `<p class="total">${esc(o.total)}</p>` : ""}</body></html>`;
}

type ReportSink = (html: string) => void;
let reportSink: ReportSink | null = null;
/** عارض التقارير داخل التطبيق يسجّل نفسه هنا، فتفتح التقارير فيه بزر رجوع بدل نافذة جديدة */
export function connectReports(fn: ReportSink | null): void {
  reportSink = fn;
}

/** يفتح نافذة الطباعة (ومنها حفظ PDF)، وإذا مُنعت النوافذ يطبع من إطار مخفي */
export function printHtml(html: string): void {
  if (reportSink) return reportSink(html);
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
