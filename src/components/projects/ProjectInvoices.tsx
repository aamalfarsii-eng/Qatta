"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { EventBundle, ExpenseItem } from "@/types/budget";
import { itemActualBase } from "@/lib/accounting";
import { ask } from "@/lib/dialog";
import { formatAmount, formatDate, formatMoney } from "@/lib/format";
import { formatMonth } from "@/lib/monthly";
import { list as listBills, openArchive, original, type Bill } from "@/lib/bills";
import { INVOICES_CHANGED, attachInvoice, dropInvoice, loadInvoiceRows, openInvoiceFile } from "@/lib/projectInvoiceStore";
import { groupInvoices, invoiceWhat, projectInvoices, searchInvoices, type InvoiceGrouping, type InvoiceRow, type ProjectInvoice } from "@/lib/projectInvoices";
import BillViewer from "../bills/BillViewer";
import { billGroupsCsv, billGroupsPrintHtml, type ReportGroup } from "@/lib/billReport";
import { downloadText, printHtml } from "@/lib/tableExport";
import { isoLocal } from "@/lib/quickDates";
import { t } from "@/lib/i18n";
import { Icon, IconChip } from "../Icon";
import { Button, Card, Segmented, Sheet, TextInput, cx } from "../ui";

/** فواتيري المحفوظة على هذا الجهاز، دون إنشاء قاعدة جديدة إن لم توجد */
async function withMyBills<T>(owner: string, read: (db: IDBDatabase) => Promise<T>): Promise<T | null> {
  if (typeof indexedDB === "undefined") return null;
  if (typeof indexedDB.databases === "function" && !(await indexedDB.databases()).some((d) => d.name === "hasba-bills-v1:" + owner)) return null;
  const db = await openArchive(owner);
  try {
    return await read(db);
  } finally {
    db.close();
  }
}

/** فواتير المشروع كلها في مكان واحد: بحث، وترتيب بالشهر أو المرحلة أو الجهة، وفتح أصل كل فاتورة */
export function ProjectInvoices({ bundle, owner, cloud, lead, onAdd, onMine, onItem, notify }: {
  bundle: EventBundle;
  owner: string;
  cloud: boolean;
  /** يدير المشروع: يضيف الفواتير ويرى أصولها */
  lead: boolean;
  onAdd: (files: File[]) => void;
  onMine: () => void;
  onItem: (item: ExpenseItem) => void;
  notify: (msg: string) => void;
}) {
  const eventId = bundle.event.id, cur = bundle.event.baseCurrency;
  const phases = bundle.event.phases ?? [];
  const remote = cloud && lead;
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">(remote ? "loading" : "ready");
  const [again, retry] = useState(0);
  const [mine, setMine] = useState<Map<string, Bill>>(() => new Map());
  const [q, setQ] = useState("");
  const [by, setBy] = useState<InvoiceGrouping>("month");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<{ file: Blob; title: string } | null>(null);
  const camera = useRef<HTMLInputElement>(null), upload = useRef<HTMLInputElement>(null), attach = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!remote) return;
    let live = true;
    const load = () => loadInvoiceRows(eventId).then((r) => { if (live) { setRows(r); setState("ready"); } }, () => { if (live) setState("failed"); });
    void load();
    const on = (e: Event) => { if ((e as CustomEvent).detail === eventId) void load(); };
    window.addEventListener(INVOICES_CHANGED, on);
    return () => { live = false; window.removeEventListener(INVOICES_CHANGED, on); };
  }, [remote, eventId, again]);
  useEffect(() => {
    let live = true;
    const load = () => withMyBills(owner, listBills).then((xs) => { if (live && xs) setMine(new Map(xs.map((b) => [b.id, b]))); }, () => undefined);
    void load();
    window.addEventListener("bills-written", load);
    window.addEventListener("bills-reload", load);
    return () => { live = false; window.removeEventListener("bills-written", load); window.removeEventListener("bills-reload", load); };
  }, [owner]);

  const all = useMemo(() => projectInvoices(bundle, rows), [bundle, rows]);
  const found = searchInvoices(all, q, phases);
  const groups = groupInvoices(found, by, cur, phases.map((p) => p.id));
  const total = groupInvoices(all, "month", cur).reduce((s, g) => s + g.total, 0);
  const current = all.find((v) => v.id === openId) ?? null;
  const hasFile = (v: ProjectInvoice) => !!v.row?.attachment || !!mine.get(v.id)?.filename;
  const missing = state === "ready" && lead ? all.filter((v) => !hasFile(v)).length : 0;
  const groupTitle = (key: string, first: ProjectInvoice) => (by === "month" ? (key ? formatMonth(key) : "بدون تاريخ") : by === "vendor" ? first.vendor || "بدون جهة" : phases.find((p) => p.id === key)?.title ?? "بدون مرحلة");

  const run = async (fn: () => Promise<void>, fallback: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify(e instanceof Error && /^اختر/.test(e.message) ? e.message : fallback);
    } finally {
      setBusy(false);
    }
  };
  const fileOf = async (v: ProjectInvoice): Promise<Blob | null> => (v.row?.attachment ? openInvoiceFile(eventId, v.row.attachment) : withMyBills(owner, (db) => original(db, v.id)));
  const show = (v: ProjectInvoice) => run(async () => {
    const file = await fileOf(v);
    if (!file) throw Error("missing");
    setView({ file, title: v.vendor || "الفاتورة" });
  }, "تعذّر فتح أصل الفاتورة. تحقق من الاتصال ثم أعد المحاولة.");
  const download = (v: ProjectInvoice) => run(async () => {
    const file = await fileOf(v);
    if (!file) throw Error("missing");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = [v.vendor || "فاتورة", v.date].filter(Boolean).join("-").replace(/[\\/:*?"<>|]/g, " ") + "." + ({ "application/pdf": "pdf", "image/png": "png", "image/webp": "webp" }[file.type] ?? "jpg");
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }, "تعذّر تنزيل الأصل. تحقق من الاتصال ثم أعد المحاولة.");
  const keep = (v: ProjectInvoice, file: Blob | null) => run(async () => {
    const saved = mine.get(v.id);
    const blob = file ?? (await withMyBills(owner, (db) => original(db, v.id)));
    if (!blob) throw Error("missing");
    await attachInvoice(eventId, v.marker, saved ?? { vendor: v.vendor, date: v.date ?? "", amount: v.items.length ? String(v.items.reduce((s, i) => s + (i.actualAmount ?? 0), 0)) : "", currency: v.items[0]?.currency ?? cur }, blob, { replace: !!file });
    notify("حُفظ أصل الفاتورة في المشروع");
  }, "لم يُرفع الأصل. تحقق من الاتصال ثم أعد المحاولة.");

  // الفاتورة المسجلة ببند واحد باسم المتجر: أسماء أصنافها أوضح من تكرار الاسم
  const what = (v: ProjectInvoice) => {
    if (v.items.length > 1) return `${v.items.length} بنود`;
    const title = v.items[0]?.title;
    if (title && title !== v.vendor) return title;
    return (v.info ?? mine.get(v.id))?.products.map((p) => p.name).filter(Boolean).slice(0, 3).join("، ") || null;
  };
  // التقرير يطابق المعروض: نفس البحث ونفس الترتيب، ونصيب كل قسم من الفاتورة
  const today = isoLocal(new Date());
  const report = (): ReportGroup[] => groups.map((g) => ({
    title: groupTitle(g.key, g.rows[0].inv),
    currency: cur,
    rows: g.rows.map(({ inv, amount }) => {
      const x = inv.info ?? mine.get(inv.id);
      return { id: inv.id, vendor: inv.vendor, date: inv.date, amount, what: invoiceWhat(inv), ref: x?.ref, folder: x?.folder, until: x?.products.map((p) => p.until).filter((d) => d && d >= today).sort()[0] };
    }),
  }));
  const reportTitle = `${t("فواتير المشروع")} · ${bundle.event.name}`;
  const chip = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold";
  const info = current && (current.info ?? mine.get(current.id) ?? null);
  return (
    <section aria-label="فواتير المشروع" className="space-y-3">
      <Card className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <IconChip name="receipt" size={20} />
          <div className="min-w-0 flex-1">
            <h2 className="title-md">فواتير المشروع</h2>
            {all.length > 0 && <p className="text-sm text-ink-700"><span>{all.length === 1 ? "فاتورة واحدة" : `${all.length} فواتير`}</span> · <b className="num">{formatMoney(total, cur)}</b></p>}
          </div>
          {lead && <Button size="sm" variant="secondary" onClick={onMine}>فواتيري</Button>}
        </div>
        {lead && (
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={() => camera.current?.click()}><Icon name="camera" size={17} /> تصوير فاتورة</Button>
            <Button variant="secondary" onClick={() => upload.current?.click()}><Icon name="upload" size={17} /> صورة أو PDF</Button>
          </div>
        )}
        <input ref={camera} hidden type="file" accept="image/*" capture="environment" aria-label="كاميرا" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onAdd([f]); }} />
        <input ref={upload} hidden multiple type="file" accept="image/jpeg,image/png,image/webp,application/pdf" aria-label="ملف الفاتورة" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) onAdd(fs); }} />
        <input ref={attach} hidden type="file" accept="image/jpeg,image/png,image/webp,application/pdf" aria-label="أصل الفاتورة" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f && current) void keep(current, f); }} />
      </Card>

      {state === "failed" && <p role="alert" className="rounded-xl bg-saffron-100 px-3 py-2 text-sm text-saffron-800">تعذّر تحميل أصول الفواتير. <button type="button" className="font-semibold underline" onClick={() => { setState("loading"); retry((n) => n + 1); }}>إعادة المحاولة</button></p>}

      {all.length > 0 && (
        <>
          <TextInput type="search" aria-label="بحث في فواتير المشروع" placeholder="المتجر أو الصنف أو المبلغ أو رقم الفاتورة" value={q} onChange={(e) => setQ(e.target.value)} />
          <Segmented className="w-full" value={by} onChange={setBy} options={[{ value: "month", label: "بالشهر" }, ...(phases.length ? [{ value: "phase" as const, label: "بالمرحلة" }] : []), { value: "vendor", label: "بالجهة" }]} />
          {missing > 0 && !q && <p className="px-1 text-xs text-ink-500">{missing === 1 ? "فاتورة واحدة بدون أصل. افتحها وأرفق صورتها." : `${missing} فواتير بدون أصل. افتحها وأرفق صورها.`}</p>}
        </>
      )}
      {state !== "loading" && !all.length && (
        <Card className="p-5 text-center text-sm text-ink-700">
          <b className="block text-base text-teal-900">لا توجد فواتير في هذا المشروع بعد</b>
          {lead && <p className="mt-1">صوّر الفاتورة أو ارفعها، وتنزل بنودها في المصاريف ويبقى أصلها هنا.</p>}
        </Card>
      )}
      {all.length > 0 && !found.length && <p className="py-6 text-center text-sm text-ink-500">لا توجد نتائج مطابقة.</p>}

      {groups.map((g) => (
        <section key={g.key} aria-label={groupTitle(g.key, g.rows[0].inv)}>
          <h3 className="mb-1.5 flex items-baseline justify-between gap-2 px-1 text-sm font-bold text-teal-900">
            <span className="min-w-0 truncate">{groupTitle(g.key, g.rows[0].inv)}</span>
            <span className="num shrink-0 text-xs text-ink-500">{formatMoney(g.total, cur)}</span>
          </h3>
          <Card className="divide-y divide-sand-100 p-0">
            {g.rows.map(({ inv, amount }) => (
              <button key={inv.id} type="button" onClick={() => setOpenId(inv.id)} className="press flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-start">
                <span className={cx("grid size-9 shrink-0 place-items-center rounded-xl", hasFile(inv) ? "bg-teal-50 text-teal-800" : "bg-sand-100 text-ink-500")}><Icon name="receipt" size={17} /></span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-ink-900">{by === "vendor" ? (inv.date ? formatDate(inv.date) : "بدون تاريخ") : inv.vendor || "بدون اسم"}</b>
                  <span className="block truncate text-xs text-ink-500">{[by === "vendor" ? null : inv.date && formatDate(inv.date), what(inv)].filter(Boolean).join(" · ")}</span>
                </span>
                {inv.items.length ? <b className="num shrink-0 text-teal-800">{formatAmount(amount, cur)}</b> : <span className={cx(chip, "shrink-0 bg-sand-100 text-ink-700")}>بلا بنود</span>}
              </button>
            ))}
          </Card>
        </section>
      ))}

      {found.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-1 text-sm">
          <span className="text-ink-500">{q ? "تقرير النتائج" : "تقرير فواتير المشروع"}:</span>
          <Button size="sm" variant="secondary" onClick={() => { downloadText(billGroupsCsv(report(), by === "month" ? "الشهر" : by === "phase" ? "المرحلة" : "الجهة"), `fawateer-${bundle.event.name}-${today}.csv`); notify("نُزّل ملف Excel (CSV)."); }}>Excel</Button>
          <Button size="sm" variant="secondary" onClick={() => printHtml(billGroupsPrintHtml(report(), reportTitle, today))}>PDF</Button>
        </div>
      )}

      <Sheet open={!!current} onClose={() => setOpenId(null)} title={current?.vendor || "فاتورة"}>
        {current && (
          <div className="space-y-4 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-ink-500">{current.date ? formatDate(current.date) : "بدون تاريخ"}</span>
              <b className="num text-xl text-teal-900">{formatMoney(current.total, cur)}</b>
            </div>
            {hasFile(current) ? (
              <div className="grid grid-cols-2 gap-2">
                <Button disabled={busy} onClick={() => void show(current)}><Icon name="eye" size={17} /> عرض الأصل</Button>
                <Button variant="secondary" disabled={busy} onClick={() => void download(current)}>تنزيل</Button>
              </div>
            ) : state !== "ready" ? null : <p className="rounded-xl bg-sand-100 px-3 py-2 text-ink-700">{lead ? "أصل هذه الفاتورة غير محفوظ في المشروع." : "أصل الفاتورة يظهر لمن يدير المشروع فقط."}</p>}
            {remote && state === "ready" && !current.row?.attachment && (
              <div className="space-y-2">
                {mine.get(current.id)?.filename && <>
                  <p className="text-xs text-ink-500">الأصل في «فواتيري» عندك وحدك. احفظه في المشروع ليراه من يديره معك.</p>
                  <Button className="w-full" variant="secondary" disabled={busy} onClick={() => void keep(current, null)}>حفظ الأصل في المشروع</Button>
                </>}
                {!mine.get(current.id)?.filename && <Button className="w-full" variant="secondary" disabled={busy} onClick={() => attach.current?.click()}><Icon name="upload" size={17} /> إرفاق صورة أو PDF</Button>}
              </div>
            )}
            {info && (info.ref || info.folder) && (
              <dl className="space-y-1">
                {info.ref && <div className="flex justify-between gap-3"><dt className="text-ink-500">رقم الفاتورة</dt><dd><bdi className="break-all">{info.ref}</bdi></dd></div>}
                {info.folder && <div className="flex justify-between gap-3"><dt className="shrink-0 text-ink-500">مكان النسخة الورقية</dt><dd className="break-words" translate="no">{info.folder}</dd></div>}
              </dl>
            )}
            {current.items.length > 0 && (
              <div>
                <h3 className="mb-1 font-bold text-teal-900">بنودها في المشروع</h3>
                <ul className="divide-y divide-sand-100">
                  {current.items.map((i) => (
                    <li key={i.id}>
                      <button type="button" disabled={!lead} onClick={() => { setOpenId(null); onItem(i); }} className="flex min-h-11 w-full items-center justify-between gap-3 py-2 text-start">
                        <span className="min-w-0"><span className="block break-words" translate="no">{i.title}</span><span className="block text-xs text-ink-500">{phases.find((p) => p.id === i.phaseId)?.title ?? (phases.length ? "بدون مرحلة" : "")}</span></span>
                        <span className="num shrink-0 font-semibold">{formatMoney(itemActualBase(i, cur) ?? 0, cur)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!!info?.products.some((p) => p.until || p.serial) && (
              <div>
                <h3 className="mb-1 font-bold text-teal-900">الضمان والأرقام التسلسلية</h3>
                <ul className="space-y-1.5">
                  {info.products.filter((p) => p.until || p.serial).map((p, k) => (
                    <li key={k}><span className="block" translate="no">{p.name}</span><span className="flex flex-wrap gap-x-3 text-xs text-ink-500">{p.until && <span>ينتهي الضمان {formatDate(p.until)}</span>}{p.serial && <bdi>{p.serial}</bdi>}</span></li>
                  ))}
                </ul>
              </div>
            )}
            {!current.items.length && current.row && (
              <>
                <p className="text-ink-700">حُذفت بنود هذه الفاتورة من مصاريف المشروع، وبقي أصلها.</p>
                {lead && <Button className="w-full" variant="danger" disabled={busy} onClick={async () => { if (await ask("إزالة هذه الفاتورة من فواتير المشروع؟")) void run(async () => { await dropInvoice(eventId, current.row!); setOpenId(null); notify("أُزيلت الفاتورة من المشروع"); }, "لم تُزل الفاتورة. حدّث الصفحة ثم أعد المحاولة."); }}>إزالة من فواتير المشروع</Button>}
              </>
            )}
            {busy && <p role="status" className="text-xs text-ink-500">جارٍ التنفيذ…</p>}
          </div>
        )}
      </Sheet>
      {/* على مستوى الصفحة، وإلا بقي العارض تحت نافذة التفاصيل */}
      {view && createPortal(<BillViewer file={view.file} title={view.title} onClose={() => setView(null)} />, document.body)}
    </section>
  );
}
