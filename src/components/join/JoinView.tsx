"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { joinInfo, sendJoin } from "@/lib/joinLink";
import { homeCountry, isValidPhone, normalizePhone } from "@/lib/phone";
import { Mascot, MascotLoader } from "@/components/art/Mascot";
import { Button, Card, EmptyState, Field, TextInput } from "../ui";

export function JoinView({ token }: { token: string }) {
  const [info, setInfo] = useState<{ event: string; owner: string } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "closed" | "offline" | "sent">("loading");
  const [name, setName] = useState("");
  const [tel, setTel] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setState("loading");
    joinInfo(token).then((i) => { setInfo(i); setState(i ? "ready" : "closed"); }, () => setState("offline"));
  }, [token]);
  useEffect(load, [load]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const phone = normalizePhone(tel, homeCountry());
    if (!name.trim()) return setMsg("اكتب اسمك");
    if (!phone || !isValidPhone(phone)) return setMsg("تحقق من الرقم (مثال: 0501234567)");
    setMsg(null);
    setBusy(true);
    const r = await sendJoin(token, name.trim(), phone).catch(() => "error" as const);
    setBusy(false);
    if (r === "ok") setState("sent");
    else if (r === "closed") setState("closed");
    else setMsg(r === "full" ? "الطلبات كثيرة الآن. كلّم صاحب الحدث." : r === "invalid" ? "تحقق من الاسم والرقم" : "تعذّر الاتصال. حاول مرة ثانية.");
  };

  if (state === "loading") return <div className="grid min-h-dvh place-items-center"><MascotLoader /></div>;
  return (
    <main className="mx-auto max-w-md px-4 py-10">
      {state === "closed" && <EmptyState art={<Mascot mood="think" size={140} className="mx-auto" />} title="رابط الانضمام متوقف">اطلب من صاحب الحدث رابطًا جديدًا.</EmptyState>}
      {state === "offline" && (
        <EmptyState art={<Mascot mood="think" size={140} className="mx-auto" />} title="تعذّر الاتصال. حاول مرة ثانية.">
          <Button className="mt-3" onClick={load}>إعادة المحاولة</Button>
        </EmptyState>
      )}
      {state === "sent" && info && (
        <EmptyState art={<Mascot mood="party" size={140} className="mx-auto" />} title="وصل طلبك">
          <span>{`ينتظر موافقة ${info.owner}. بعدها سجّل في حسبة بالرقم نفسه وتلقى الحدث عندك.`}</span>
          <a href="/" className="btn-primary press mt-5 flex min-h-12 items-center justify-center rounded-[14px] px-4 font-semibold">افتح حسبة</a>
        </EmptyState>
      )}
      {state === "ready" && info && (
        <Card className="p-5">
          <Mascot mood="hello" size={110} className="mx-auto" />
          <h1 className="mt-3 text-center font-display text-2xl font-bold text-ink-900" translate="no">{info.event}</h1>
          <p className="mt-1 text-center text-sm text-ink-700">{`دعوة من ${info.owner} لتقسيم المصاريف`}</p>
          <form onSubmit={send} className="mt-5 space-y-3">
            <Field label="اسمك"><TextInput name="name" autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="رقم جوالك"><TextInput name="tel" type="tel" autoComplete="tel" dir="ltr" className="text-left" placeholder={homeCountry() === "966" ? "05xxxxxxxx" : ""} value={tel} onChange={(e) => setTel(e.target.value)} /></Field>
            {msg && <p role="alert" className="text-sm text-over-600">{msg}</p>}
            <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "جارٍ الإرسال…" : "انضم"}</Button>
          </form>
          <p className="mt-3 text-center text-xs text-ink-500">اسمك ورقمك يوصلون لصاحب الحدث، وإذا أضافك يشوفهم المشاركون معك. <a href="/privacy" className="underline">الخصوصية</a></p>
        </Card>
      )}
    </main>
  );
}
