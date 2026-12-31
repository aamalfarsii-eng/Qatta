"use client";

import { useEffect, useState } from "react";
import type { AdminUserRow } from "@/types/budget";
import { getSupabase } from "@/lib/supabase";
import { t } from "@/lib/i18n";
import { pointsText } from "@/lib/points";
import { toLatinDigits } from "@/lib/phone";
import { Button, Field, TextInput } from "../ui";

export type AdminPointsInfo = { mode: "off" | "pilot" | "on"; gifts?: number; balances: Record<string, number> };
/** null ما دام ملف النقاط لم يُشغَّل في القاعدة */
export function useAdminPoints(): [AdminPointsInfo | null, () => void] {
  const [info, setInfo] = useState<AdminPointsInfo | null>(null);
  const load = () => void getSupabase()?.rpc("admin_points").then(({ data, error }) => {
    if (!error && data) setInfo(data as AdminPointsInfo);
  });
  useEffect(load, []);
  return [info, load];
}

export function AddPoints({ user, balance, pilot, onDone }: { user: AdminUserRow; balance: number; pilot: boolean; onDone: () => void }) {
  const [amount, setAmount] = useState("100");
  const [reason, setReason] = useState("");
  // نفس المعرّف مع إعادة المحاولة: الشحن الواحد ما يتكرر
  const [ref] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [total, setTotal] = useState<number | null>(null);
  const n = Number(toLatinDigits(amount.trim()));
  const ok = Number.isInteger(n) && n >= 1 && n <= 10000;
  if (total != null) return <p role="status" className="rounded-xl bg-save-50 px-3 py-2 text-sm font-semibold text-save-600">{t("تمت الإضافة. رصيد {name} الآن {n}.", { name: user.displayName, n: pointsText(total) })}</p>;
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      if (!ok || busy) return;
      setBusy(true);
      setMsg("");
      const { data, error } = (await getSupabase()?.rpc("admin_add_points", { target_phone: user.phone, amount: n, reason, p_ref: ref })) ?? { data: null, error: true };
      setBusy(false);
      if (error || typeof data !== "number") return setMsg("تعذّرت إضافة النقاط. جرّب مرة ثانية.");
      setTotal(data);
      onDone();
    }}>
      <p className="text-sm text-ink-700">{t("رصيد {name} الآن {n}.", { name: user.displayName, n: balance ? pointsText(balance) : t("صفر") })}</p>
      {pilot && <p className="rounded-xl bg-sand-100 px-3 py-2 text-xs text-ink-700">النقاط الآن في التجربة على حسابك فقط. النقاط التي تضيفها لغيرك تنحفظ له، وتظهر عنده بعد الإطلاق.</p>}
      <Field label="عدد النقاط" hint="كل 10 نقاط تساوي ريال"><TextInput inputMode="numeric" dir="ltr" className="num text-left" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="السبب (اختياري)"><TextInput value={reason} maxLength={80} onChange={(e) => setReason(e.target.value)} placeholder="مثال: هدية" /></Field>
      {msg && <p role="alert" className="text-sm font-semibold text-over-600">{msg}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={busy || !ok}>{busy ? "لحظة…" : "إضافة نقاط"}</Button>
    </form>
  );
}
