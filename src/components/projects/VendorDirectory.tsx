"use client";
// H6: ملفات الجهات (مقاول/مورد) داخل تبويب «الجهات» في المشروع.
// تظهر فقط في وضع السحابة وبعد إنشاء جدول project_vendors؛ قبلها يبقى التبويب كما كان.
import { useEffect, useState } from "react";
import { ask } from "@/lib/dialog";
import { getSupabase } from "@/lib/supabase";
import { missingTable } from "@/lib/dbErrors";
import { uuid } from "@/lib/ids";
import { formatPhoneDisplay } from "@/lib/phone";
import { VENDOR_KINDS, checkVendor, findVendor, unprofiled, vendorFromRow, vendorToRow, type Vendor, type VendorInput, type VendorKind, type VendorField } from "@/lib/vendors";

const link = "inline-flex min-h-11 items-center rounded-xl bg-teal-50 px-3 text-sm font-bold text-teal-900";
const field = "w-full min-w-0 rounded-xl border border-sand-200 bg-white p-2 text-base";
const blank = (name = ""): VendorInput => ({ name, kind: "contractor", phone: "", crNumber: "", note: "", rating: null });

/** يُرسل أسماء الجهات المسجلة لنموذج البند (قائمة الاقتراحات) */
export const VENDORS_EVENT = "project-vendors";

export function VendorDirectory({ eventId, names, canEdit, onNames }: { eventId: string; names: string[]; canEdit: boolean; onNames?: (names: string[]) => void }) {
  const db = getSupabase();
  const [list, setList] = useState<Vendor[] | null>(null);
  const [draft, setDraft] = useState<{ id?: string; input: VendorInput } | null>(null);
  const [msg, say] = useState("");
  const [bad, setBad] = useState<{ field: VendorField; error: string } | null>(null);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!db) return;
    let live = true;
    void (async () => {
      const { data, error } = await db.from("project_vendors").select("*").eq("event_id", eventId).order("name");
      if (!live) return;
      if (error) {
        if (!missingTable(error)) say("تعذّر تحميل ملفات الجهات");
        return;
      }
      setList((data ?? []).map(vendorFromRow));
    })().catch(() => live && say("تعذّر الاتصال"));
    return () => {
      live = false;
    };
  }, [db, eventId]);

  useEffect(() => {
    if (list) window.dispatchEvent(new CustomEvent(VENDORS_EVENT, { detail: { eventId, names: list.map((v) => v.name) } }));
    if (list) onNames?.(list.map((v) => v.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, eventId]);

  if (!db || !list) return msg ? <p className="py-2 text-sm text-over-700">{msg}</p> : null;

  const save = async () => {
    if (!draft || busy) return;
    const checked = checkVendor(draft.input, list, draft.id);
    if ("error" in checked) {
      setBad({ field: checked.field, error: checked.error });
      requestAnimationFrame(() => document.getElementById("vendor-" + checked.field)?.focus());
      return;
    }
    setBad(null);
    const v: Vendor = { id: draft.id ?? uuid(), eventId, ...checked.fields };
    setBusy(true);
    say("");
    try {
      const { error } = await db.from("project_vendors").upsert(vendorToRow(v));
      if (error) return say("تعذّر الحفظ. تحقق من الاتصال والصلاحيات.");
      setList((l) => [...(l ?? []).filter((x) => x.id !== v.id), v].sort((a, b) => a.name.localeCompare(b.name, "ar")));
      setDraft(null);
      setSaved(`تم حفظ «${v.name}»`);
      setTimeout(() => setSaved(""), 3500);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (v: Vendor) => {
    if (!(await ask(`حذف ملف «${v.name}»؟ تبقى البنود والدفعات كما هي.`))) return;
    const { error } = await db.from("project_vendors").delete().eq("id", v.id);
    if (error) return say("تعذّر الحذف");
    setList((l) => (l ?? []).filter((x) => x.id !== v.id));
  };
  const missing = unprofiled(list, names);
  const set = (p: Partial<VendorInput>) => {
    if (bad && bad.field in p) setBad(null);
    setDraft((d) => (d ? { ...d, input: { ...d.input, ...p } } : d));
  };
  const inv = (f: VendorField) => (bad?.field === f ? { "aria-invalid": true as const, "aria-describedby": "vendor-err-" + f } : {});
  const errFor = (f: VendorField) => bad?.field === f ? <span id={"vendor-err-" + f} role="alert" className="mt-1 block text-xs font-semibold text-over-700">{bad.error}</span> : null;
  const fieldCls = (f: VendorField) => field + (bad?.field === f ? " border-over-600 ring-2 ring-over-600/20" : "");

  return (
    <section aria-label="ملفات الجهات" className="space-y-2 border-b border-sand-100 py-3">
      <div className="flex items-center justify-between gap-2">
        <strong>ملفات الجهات ({list.length})</strong>
        {canEdit && !draft && <button className={link} onClick={() => setDraft({ input: blank() })}>+ جهة جديدة</button>}
      </div>
      {msg && !draft && <p className="text-sm text-over-700" role="alert">{msg}</p>}
      {saved && <p className="text-sm font-semibold text-save-600" role="status">{saved}</p>}
      {draft && (
        <div className="space-y-2 rounded-2xl bg-sand-100/70 p-3">
          <label className="block text-sm">الاسم<input id="vendor-name" className={fieldCls("name")} {...inv("name")} value={draft.input.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} />{errFor("name")}</label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-sm">النوع
              <select className={field} value={draft.input.kind} onChange={(e) => set({ kind: e.target.value as VendorKind })}>
                {Object.entries(VENDOR_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label className="block text-sm">التقييم
              <select className={field} value={draft.input.rating ?? ""} onChange={(e) => set({ rating: e.target.value ? Number(e.target.value) : null })}>
                <option value="">بدون</option>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-sm">الجوال (اختياري)<input id="vendor-phone" className={fieldCls("phone")} {...inv("phone")} dir="ltr" inputMode="tel" value={draft.input.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="05xxxxxxxx" />{errFor("phone")}</label>
          <label className="block text-sm">السجل التجاري (اختياري)<input id="vendor-crNumber" className={fieldCls("crNumber")} {...inv("crNumber")} dir="ltr" inputMode="numeric" value={draft.input.crNumber} maxLength={40} onChange={(e) => set({ crNumber: e.target.value })} />{errFor("crNumber")}</label>
          <label className="block text-sm">ملاحظات<textarea id="vendor-note" className={fieldCls("note")} {...inv("note")} rows={2} maxLength={2000} value={draft.input.note} onChange={(e) => set({ note: e.target.value })} />{errFor("note")}</label>
          <div className="grid grid-cols-2 gap-2">
            <button className={link + " justify-center bg-teal-700 text-white"} disabled={busy} onClick={() => void save()}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button>
            <button className={link + " justify-center"} onClick={() => { setDraft(null); say(""); setBad(null); }}>إلغاء</button>
          </div>
          {msg && <p className="text-sm font-semibold text-over-700" role="alert">{msg}</p>}
        </div>
      )}
      {list.map((v) => (
        <div key={v.id} className="rounded-2xl border border-sand-200 p-3 text-sm">
          <div className="flex items-start justify-between gap-2">
            <p className="font-bold">{v.name} <span className="text-xs font-normal text-ink-500">· {VENDOR_KINDS[v.kind]}{v.rating ? " · " + "★".repeat(v.rating) : ""}</span></p>
            {canEdit && (
              <span className="flex shrink-0 gap-1">
                <button className="min-h-11 px-2 text-xs underline" onClick={() => setDraft({ id: v.id, input: { name: v.name, kind: v.kind, phone: v.phone ?? "", crNumber: v.crNumber ?? "", note: v.note, rating: v.rating } })}>تعديل</button>
                <button className="min-h-11 px-2 text-xs text-over-700 underline" onClick={() => void remove(v)}>حذف</button>
              </span>
            )}
          </div>
          {v.crNumber && <p className="text-xs text-ink-500">السجل التجاري <bdi>{v.crNumber}</bdi></p>}
          {v.note && <p className="whitespace-pre-wrap text-xs text-ink-700">{v.note}</p>}
          {v.phone && (
            <p className="mt-1 flex flex-wrap gap-2">
              <a className={link} href={"tel:" + v.phone} dir="ltr">{formatPhoneDisplay(v.phone)}</a>
              <a className={link} href={"https://wa.me/" + v.phone.replace(/\D/g, "")} target="_blank" rel="noopener noreferrer">واتساب</a>
            </p>
          )}
          {!names.some((n) => findVendor([v], n)) && <p className="text-xs text-ink-500">لا توجد بنود بهذا الاسم بعد.</p>}
        </div>
      ))}
      {canEdit && missing.length > 0 && (
        <p className="flex flex-wrap items-center gap-1 text-xs text-ink-500">
          جهات بلا ملف:
          {missing.slice(0, 8).map((n) => <button key={n} className={link} onClick={() => setDraft({ input: blank(n) })}>+ {n}</button>)}
        </p>
      )}
    </section>
  );
}
