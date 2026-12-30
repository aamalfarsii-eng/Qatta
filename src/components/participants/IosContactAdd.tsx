"use client";

// إضافة من جهات الآيفون. سفاري ما يسمح للمواقع تفتح قائمة الجهات، فنستخدم ما يسمح به:
// «تعبئة جهة الاتصال» فوق الكيبورد تعبّي الاسم والرقم، أو ملف الجهات المصدّر لاختيار أكثر من شخص.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { IOS_PICK_EVENT, chooseFromBook, parseVCards, toPickedContacts, type IosPickRequest, type PickedContact } from "@/lib/contacts";
import { formatPhoneDisplay, homeCountry, isValidPhone, normalizePhone } from "@/lib/phone";
import { Button, Field, Sheet, TextInput } from "../ui";
import { Icon } from "../Icon";

export function IosContactAdd() {
  const [req, setReq] = useState<IosPickRequest | null>(null);
  const [added, setAdded] = useState<PickedContact[]>([]);
  const [name, setName] = useState("");
  const [tel, setTel] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const nameBox = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onPick = (e: Event) => {
      const detail = (e as CustomEvent<IosPickRequest>).detail;
      if (!detail) return;
      setAdded([]); setName(""); setTel(""); setMsg(null);
      setReq(detail);
    };
    window.addEventListener(IOS_PICK_EVENT, onPick);
    return () => window.removeEventListener(IOS_PICK_EVENT, onPick);
  }, []);

  const finish = (people: PickedContact[]) => { req?.done(people); setReq(null); };
  const typed = name.trim() || tel.trim();
  /** اللي في الخانات الآن مع المضافين، أو null لو الرقم غير صحيح */
  const withTyped = (): PickedContact[] | null => {
    if (!typed) return added;
    const phone = tel.trim() ? normalizePhone(tel, homeCountry()) : null;
    if (tel.trim() && !isValidPhone(phone)) { setMsg("تحقق من الرقم (مثال: 0501234567)"); return null; }
    if (phone && added.some((p) => p.phoneNormalized === phone)) { setMsg("هذا الرقم مضاف مسبقاً"); return null; }
    return [...added, { name: name.trim(), phoneNormalized: phone }];
  };
  const another = (e: FormEvent) => {
    e.preventDefault();
    const next = withTyped();
    if (!next || !typed) return;
    setAdded(next); setName(""); setTel(""); setMsg(null);
    nameBox.current?.focus();
  };
  const readFile = async (f?: File) => {
    if (file.current) file.current.value = "";
    if (!f) return;
    const book = parseVCards(await f.text().catch(() => ""));
    if (!book.length) return setMsg("ما لقيت في الملف جهات فيها أرقام.");
    setMsg(null);
    const chosen = toPickedContacts((await chooseFromBook(book)).map((c) => ({ name: [c.name], tel: c.tels })));
    if (chosen.length) setAdded((xs) => [...xs, ...chosen.filter((c) => !c.phoneNormalized || !xs.some((x) => x.phoneNormalized === c.phoneNormalized))]);
  };
  const total = added.length + (typed ? 1 : 0);

  return (
    <Sheet open={!!req} onClose={() => finish([])} title="من جهات الآيفون">
      <form onSubmit={another} autoComplete="on" className="space-y-3">
        <ol className="list-decimal space-y-0.5 rounded-xl bg-teal-50 py-2.5 pe-3 ps-8 text-sm text-teal-900">
          <li>اضغط خانة الاسم</li>
          <li>فوق الكيبورد اضغط «تعبئة جهة الاتصال»</li>
          <li>اضغط «جهة اتصال أخرى» واختر الشخص</li>
        </ol>
        <Field label="الاسم">
          <TextInput ref={nameBox} name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="رقم الجوال">
          <TextInput name="tel" type="tel" autoComplete="tel" dir="ltr" className="text-left" value={tel} onChange={(e) => setTel(e.target.value)} />
        </Field>
        {msg && <p role="alert" className="text-sm text-over-600">{msg}</p>}
        {added.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {added.map((p, i) => (
              <li key={i} className="inline-flex items-center gap-1 rounded-full bg-sand-100 ps-3 text-sm">
                <span className="max-w-40 truncate" translate="no">{p.name || formatPhoneDisplay(p.phoneNormalized)}</span>
                <button type="button" className="press grid size-9 place-items-center rounded-full text-ink-500" aria-label={`إزالة ${p.name || formatPhoneDisplay(p.phoneNormalized)}`} onClick={() => setAdded((xs) => xs.filter((_, j) => j !== i))}>
                  <Icon name="close" size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Button type="button" className="flex-1" disabled={!total} onClick={() => { const all = withTyped(); if (all) finish(all); }}>{total ? `أضف ${total}` : "أضف"}</Button>
          <Button type="submit" variant="secondary" disabled={!typed}>شخص آخر</Button>
        </div>
      </form>
      <details className="mt-4 rounded-xl border border-sand-200 px-3 py-2.5 text-sm">
        <summary className="font-semibold text-teal-800">اختيار أكثر من شخص دفعة وحدة</summary>
        <ol className="mt-2 list-decimal space-y-0.5 ps-5 text-ink-700">
          <li>افتح تطبيق جهات الاتصال، وارجع إلى القوائم</li>
          <li>اضغط مطولًا على «كل جهات الاتصال» ثم «تصدير»</li>
          <li>احفظه في «الملفات»، وارجع هنا واختره</li>
        </ol>
        <p className="mt-1 text-xs text-ink-500">يُقرأ الملف على جوالك فقط، ويُضاف من تختاره.</p>
        <input ref={file} type="file" accept=".vcf,text/vcard,text/x-vcard" hidden onChange={(e) => void readFile(e.target.files?.[0])} />
        <Button type="button" variant="secondary" className="mt-2 w-full" onClick={() => file.current?.click()}>اختر ملف الجهات</Button>
      </details>
    </Sheet>
  );
}
