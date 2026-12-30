"use client";

// إضافة من جهات الآيفون. متصفحات الآيفون ما تسمح للمواقع تفتح قائمة الجهات، فنستخدم المسموح في كل متصفح:
// سفاري: «تعبئة جهة الاتصال» فوق الكيبورد. وكروم وغيره ما فيهم هذا الاقتراح، فاللصق أولًا (رسالة واتساب مثلًا).
// وفي الكل: ملف الجهات المصدّر لاختيار أكثر من شخص.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { IOS_PICK_EVENT, chooseFromBook, isIOS, isIosSafari, parsePastedPeople, parseVCards, toPickedContacts, type IosPickRequest, type PickedContact } from "@/lib/contacts";
import { formatPhoneDisplay, homeCountry, isValidPhone, normalizePhone } from "@/lib/phone";
import { t } from "@/lib/i18n";
import { Button, Field, Sheet, TextInput, copyText } from "../ui";
import { Icon } from "../Icon";

export function IosContactAdd() {
  const [req, setReq] = useState<IosPickRequest | null>(null);
  const [added, setAdded] = useState<PickedContact[]>([]);
  const [name, setName] = useState("");
  const [tel, setTel] = useState("");
  const [pasted, setPasted] = useState("");
  const [safari, setSafari] = useState(true);
  const [ios, setIos] = useState(true);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const nameBox = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onPick = (e: Event) => {
      const detail = (e as CustomEvent<IosPickRequest>).detail;
      if (!detail) return;
      setAdded([]); setName(""); setTel(""); setPasted(""); setCopied(false); setMsg(null);
      setIos(isIOS());
      setSafari(isIOS() && isIosSafari());
      setReq(detail);
    };
    window.addEventListener(IOS_PICK_EVENT, onPick);
    return () => window.removeEventListener(IOS_PICK_EVENT, onPick);
  }, []);

  const finish = (people: PickedContact[]) => { req?.done(people); setReq(null); };
  const typed = name.trim() || tel.trim();
  const fresh = (list: PickedContact[], have: PickedContact[]) => list.filter((c) => !c.phoneNormalized || !have.some((x) => x.phoneNormalized === c.phoneNormalized));
  const fromText = fresh(parsePastedPeople(pasted), added);
  const people = [...added, ...fromText];
  /** اللي في الخانات الآن مع المضافين، أو null لو الرقم غير صحيح */
  const withTyped = (): PickedContact[] | null => {
    if (!typed) return people;
    const phone = tel.trim() ? normalizePhone(tel, homeCountry()) : null;
    if (tel.trim() && !isValidPhone(phone)) { setMsg("تحقق من الرقم (مثال: 0501234567)"); return null; }
    if (phone && people.some((p) => p.phoneNormalized === phone)) { setMsg("هذا الرقم مضاف مسبقاً"); return null; }
    return [...people, { name: name.trim(), phoneNormalized: phone }];
  };
  const another = (e: FormEvent) => {
    e.preventDefault();
    const next = withTyped();
    if (!next || !typed) return;
    setAdded(next); setPasted(""); setName(""); setTel(""); setMsg(null);
    nameBox.current?.focus();
  };
  const readFile = async (f?: File) => {
    if (file.current) file.current.value = "";
    if (!f) return;
    const book = parseVCards(await f.text().catch(() => ""));
    if (!book.length) return setMsg("ما لقيت في الملف جهات فيها أرقام.");
    setMsg(null);
    const chosen = toPickedContacts((await chooseFromBook(book)).map((c) => ({ name: [c.name], tel: c.tels })));
    if (chosen.length) setAdded((xs) => [...xs, ...fresh(chosen, xs)]);
  };
  const total = people.length + (typed ? 1 : 0);

  const askWhatsApp = () => window.open(`https://wa.me/?text=${encodeURIComponent(t("هلا، أرسل لي اسمك ورقم جوالك في رسالة وحدة عشان أضيفك في حسبة ونقسم المصاريف."))}`, "_blank", "noopener");
  const paste = (
    <div className="space-y-2">
      <Field label="الصق أسماء وأرقام">
        <textarea rows={3} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="خالد 0501234567"
          className="w-full rounded-xl border border-sand-300 bg-surface px-3 py-2.5 text-base text-ink-900 placeholder:text-ink-500" />
      </Field>
      <p className="text-xs text-ink-500">انسخ رسائلهم من واتساب والصقها هنا، ونطلع منها الأسماء والأرقام.</p>
      {pasted.trim() && !parsePastedPeople(pasted).length && <p role="status" className="text-sm text-over-600">ما لقيت رقم جوال في النص.</p>}
      <Button type="button" variant="secondary" className="w-full" onClick={askWhatsApp}>اطلب أسماءهم وأرقامهم بواتساب</Button>
    </div>
  );

  return (
    <Sheet open={!!req} onClose={() => finish([])} title={ios ? "من جهات الآيفون" : "من الجهات"}>
      <form onSubmit={another} autoComplete="on" className="space-y-3">
        {safari ? (
          <ol className="list-decimal space-y-0.5 rounded-xl bg-teal-50 py-2.5 pe-3 ps-8 text-sm text-teal-900">
            <li>اضغط خانة الاسم</li>
            <li>فوق الكيبورد اضغط «تعبئة جهة الاتصال»</li>
            <li>اضغط «جهة اتصال أخرى» واختر الشخص</li>
          </ol>
        ) : (
          <>
            <p className="rounded-xl bg-teal-50 px-3 py-2.5 text-sm text-teal-900">المتصفح هنا ما يقدر يفتح جهات الجوال. أضفهم بالطريقة الأسهل لك:</p>
            {paste}
            <p className="text-sm font-semibold text-ink-700">أو اكتب شخصًا</p>
          </>
        )}
        <Field label="الاسم">
          <TextInput ref={nameBox} name="name" autoComplete={safari ? "name" : "off"} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="رقم الجوال">
          <TextInput name="tel" type="tel" autoComplete={safari ? "tel" : "off"} dir="ltr" className="text-left" value={tel} onChange={(e) => setTel(e.target.value)} />
        </Field>
        {msg && <p role="alert" className="text-sm text-over-600">{msg}</p>}
        {people.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {people.map((p, i) => (
              <li key={i} className="inline-flex items-center gap-1 rounded-full bg-sand-100 ps-3 text-sm">
                <span className="max-w-40 truncate" translate="no">{p.name || formatPhoneDisplay(p.phoneNormalized)}</span>
                {i < added.length ? <button type="button" className="press grid size-9 place-items-center rounded-full text-ink-500" aria-label={`إزالة ${p.name || formatPhoneDisplay(p.phoneNormalized)}`} onClick={() => setAdded((xs) => xs.filter((_, j) => j !== i))}>
                  <Icon name="close" size={13} />
                </button> : <span className="py-2 pe-3" />}
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Button type="button" className="flex-1" disabled={!total} onClick={() => { const all = withTyped(); if (all) finish(all); }}>{total ? `أضف ${total}` : "أضف"}</Button>
          <Button type="submit" variant="secondary" disabled={!typed}>شخص آخر</Button>
        </div>
      </form>
      {safari && (
        <details className="mt-4 rounded-xl border border-sand-200 px-3 py-2.5 text-sm">
          <summary className="font-semibold text-teal-800">لصق أسماء وأرقام</summary>
          <div className="mt-2">{paste}</div>
        </details>
      )}
      {ios && <details className="mt-4 rounded-xl border border-sand-200 px-3 py-2.5 text-sm">
        <summary className="font-semibold text-teal-800">اختيار أكثر من شخص دفعة وحدة</summary>
        <ol className="mt-2 list-decimal space-y-0.5 ps-5 text-ink-700">
          <li>افتح تطبيق جهات الاتصال، وارجع إلى القوائم</li>
          <li>اضغط مطولًا على «كل جهات الاتصال» ثم «تصدير»</li>
          <li>احفظه في «الملفات»، وارجع هنا واختره</li>
        </ol>
        <p className="mt-1 text-xs text-ink-500">يُقرأ الملف على جوالك فقط، ويُضاف من تختاره.</p>
        <input ref={file} type="file" accept=".vcf,text/vcard,text/x-vcard" hidden onChange={(e) => void readFile(e.target.files?.[0])} />
        <Button type="button" variant="secondary" className="mt-2 w-full" onClick={() => file.current?.click()}>اختر ملف الجهات</Button>
      </details>}
      {ios && !safari && (
        <div className="mt-4 flex items-center justify-between gap-3 text-sm text-ink-700">
          <p>في سفاري تقدر تختار الشخص من جهاتك مباشرة. انسخ الرابط وافتحه فيه.</p>
          <Button type="button" size="sm" variant="secondary" onClick={() => void copyText(window.location.origin).then(() => setCopied(true))}>{copied ? "نُسخ" : "نسخ الرابط"}</Button>
        </div>
      )}
    </Sheet>
  );
}
