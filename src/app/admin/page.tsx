"use client";

// لوحة الأدمن: إحصاءات التطبيق ومستخدموه — تظهر فقط لأرقام جدول app_admins في Supabase.

import { Mascot } from "@/components/art/Mascot";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { AdminOverview, AdminUserRow } from "@/types/budget";
import { formatDate } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";
import { getStorage } from "@/lib/storage";
import { t } from "@/lib/i18n";
import { AdminFeedback } from "@/components/talk/AdminFeedback";
import { AdminCosts } from "@/components/talk/AdminCosts";
import { AddPoints, useAdminPoints } from "@/components/talk/AdminPoints";
import { Button, Card, EmptyState, Field, Sheet, TextInput, copyText } from "@/components/ui";

type State = { kind: "loading" } | { kind: "denied"; reason: string } | { kind: "ready"; data: AdminOverview };

export default function AdminPage() {
  const storage = useMemo(() => getStorage(), []);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [q, setQ] = useState("");
  const [resetFor, setResetFor] = useState<AdminUserRow | null>(null);
  const [deleteFor, setDeleteFor] = useState<AdminUserRow | null>(null);
  const [pointsFor, setPointsFor] = useState<AdminUserRow | null>(null);
  const [points, reloadPoints] = useAdminPoints();

  useEffect(() => {
    document.title = "لوحة الأدمن — حسبة";
    (async () => {
      if (storage.mode !== "cloud") return setState({ kind: "denied", reason: "لوحة الأدمن تحتاج المزامنة السحابية (Supabase)." });
      const me = await storage.getCurrentProfile().catch(() => null);
      if (!me) return setState({ kind: "denied", reason: "سجّل دخولك أولاً." });
      try {
        setState({ kind: "ready", data: await storage.adminOverview() });
      } catch (e) {
        setState({ kind: "denied", reason: e instanceof Error ? e.message : "هذه الصفحة للأدمن فقط" });
      }
    })();
  }, [storage]);

  const users =
    state.kind === "ready"
      ? state.data.users.filter((u) => !q.trim() || u.displayName.includes(q.trim()) || u.phone.includes(q.replace(/\D/g, "")))
      : [];

  return (
    <div className="mx-auto min-h-dvh max-w-4xl pb-16">
      <header className="safe-top rounded-b-[32px] hero-bg px-5 pb-12 pt-6 text-white">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-3xl font-bold">لوحة الأدمن</h1>
          <Link href="/" className="press rounded-full bg-white/10 px-4 py-2 text-sm font-semibold shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] hover:bg-white/20">
            رجوع للتطبيق
          </Link>
        </div>
        <p className="mt-2 text-sm text-teal-100">مستخدمو حسبة — منفصلة عن حسابات AllinLingo.</p>
        <div aria-hidden className="sadu mt-5" />
      </header>

      <main className="stagger -mt-8 space-y-4 px-4">
        {state.kind === "loading" && <Card className="p-6 text-center text-sm text-ink-500">جارٍ التحميل…</Card>}
        {state.kind === "denied" && (
          <EmptyState art={<Mascot mood="think" size={140} className="mx-auto" />} title="ما تقدر تدخل هذه الصفحة">
            {state.reason}
          </EmptyState>
        )}
        {state.kind === "ready" && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="المستخدمون" value={state.data.totals.users} />
              <Stat label="المناسبات" value={state.data.totals.events} />
              <Stat label="المشاركون" value={state.data.totals.participants} />
              <Stat label="البنود" value={state.data.totals.items} />
            </div>

            <CreateUser onCreate={(phone,name,pw)=>storage.adminCreateUser(phone,name,pw)} />
            <AdminFeedback />
            <AdminCosts />

            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sand-100 px-4 py-3">
                <div>
                  <p className="font-bold">المستخدمون ({state.data.users.length})</p>
                  {points?.gifts != null && <p className="text-xs text-ink-500">هدايا الترحيب هذا الشهر <b className="num text-ink-700">{points.gifts}</b></p>}
                </div>
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="ابحث بالاسم أو الرقم"
                  aria-label="بحث في المستخدمين"
                  className="h-9 w-full rounded-xl border border-sand-200 bg-surface/70 px-3 text-sm outline-none focus:border-teal-600 sm:w-60"
                />
              </div>
              {users.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-ink-500">لا يوجد مستخدمون مطابقون.</p>
              ) : (
                <ul className="divide-y divide-sand-100">
                  {users.map((u) => (
                    <li key={u.phone} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{u.displayName || "—"}</p>
                        <p className="num text-xs text-ink-500">{formatPhoneDisplay(u.phone)}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-ink-500">
                        <span>
                          سجّل <b className="text-ink-700">{formatDate(u.createdAt)}</b>
                        </span>
                        <span>
                          مناسباته <b className="num text-ink-700">{u.eventsOwned}</b>
                        </span>
                        <span>
                          مضاف في <b className="num text-ink-700">{u.eventsJoined}</b>
                        </span>
                        <button onClick={async () => { try { await storage.adminActivateUser(u.phone); alert(t("تم تفعيل {name}", { name: u.displayName })); } catch (e) { alert(t(e instanceof Error ? e.message : "تعذّر التفعيل")); } }} className="press rounded-full bg-teal-50 px-3 py-1 font-semibold text-teal-800 hover:bg-teal-100">
                          تفعيل
                        </button>
                        {points && (
                          <>
                            <span>
                              نقاطه <b className="num text-ink-700">{points.balances[u.phone] ?? 0}</b>
                            </span>
                            <button onClick={() => setPointsFor(u)} className="press rounded-full bg-sand-100 px-3 py-1 font-semibold text-teal-800 hover:bg-teal-50">
                              إضافة نقاط
                            </button>
                          </>
                        )}
                        <button onClick={() => setResetFor(u)} className="press rounded-full bg-sand-100 px-3 py-1 font-semibold text-teal-800 hover:bg-teal-50">
                          إعادة تعيين الرمز
                        </button>
                        <button onClick={() => setDeleteFor(u)} className="press rounded-full bg-over-50 px-3 py-1 font-semibold text-over-600 hover:bg-over-50">
                          حذف
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        )}
      </main>

      <Sheet open={!!resetFor} onClose={() => setResetFor(null)} title="إعادة تعيين الرمز">
        {resetFor && <ResetPassword user={resetFor} onReset={(pw) => storage.adminResetPassword(resetFor.phone, pw)} />}
      </Sheet>

      <Sheet open={!!pointsFor} onClose={() => setPointsFor(null)} title="إضافة نقاط">
        {pointsFor && points && <AddPoints key={pointsFor.phone} user={pointsFor} balance={points.balances[pointsFor.phone] ?? 0} pilot={points.mode === "pilot"} onDone={reloadPoints} />}
      </Sheet>

      <Sheet open={!!deleteFor} onClose={() => setDeleteFor(null)} title="حذف مستخدم">
        {deleteFor && (
          <DeleteUser
            user={deleteFor}
            onDelete={async () => {
              await storage.adminDeleteUser(deleteFor.phone);
              setDeleteFor(null);
              setState({ kind: "ready", data: await storage.adminOverview() });
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function tempPassword(): string {
  const digits = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  return "qt" + String(digits).padStart(6, "0");
}

function ResetPassword({ user, onReset }: { user: AdminUserRow; onReset: (pw: string) => Promise<void> }) {
  const [pw, setPw] = useState(tempPassword);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const message = `أهلاً ${user.displayName}، رمزك المؤقت في حسبة: ${pw}\nادخل من gethisba.com وغيّره من «الرمز السري».`;

  if (done) {
    return (
      <div className="space-y-4">
        <p className="rounded-xl bg-save-50 px-3 py-2 text-sm font-semibold text-save-600">
          تم. الرمز المؤقت لـ {user.displayName}: <b className="num">{pw}</b>
        </p>
        <p className="text-xs text-ink-500">أرسله له، وبعد ما يدخل يغيّره من «الرمز السري».</p>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            onClick={async () => {
              setCopied(await copyText(message));
            }}
          >
            {copied ? "تم النسخ" : "نسخ الرسالة"}
          </Button>
          <a
            href={`https://wa.me/${user.phone.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noreferrer"
            className="press inline-flex h-10 items-center justify-center rounded-[14px] bg-[#25d366] text-sm font-semibold text-white"
          >
            إرسال واتساب
          </a>
        </div>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await onReset(pw);
          setDone(true);
        } catch (err) {
          setError(err instanceof Error ? err.message : "تعذّر إعادة التعيين");
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-sm text-ink-700">
        رمز مؤقت جديد لـ <b>{user.displayName}</b> <bdi dir="ltr" className="num text-ink-500">{formatPhoneDisplay(user.phone)}</bdi>. رمزه القديم يتوقف فوراً.
      </p>
      <Field label="الرمز المؤقت">
        <TextInput value={pw} onChange={(e) => setPw(e.target.value)} dir="ltr" className="text-left text-base tracking-wide" />
      </Field>
      {error && (
        <p role="alert" className="text-sm font-semibold text-over-600">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={busy || pw.length < 6}>
        {busy ? "لحظة…" : "تعيين الرمز المؤقت"}
      </Button>
    </form>
  );
}

function DeleteUser({ user, onDelete }: { user: AdminUserRow; onDelete: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-ink-700">
        حذف حساب <b>{user.displayName}</b> <bdi dir="ltr" className="num text-ink-500">{formatPhoneDisplay(user.phone)}</bdi> نهائياً؟
        بينحذف حسابه ومناسباته ومشاريعه التي يملكها، وما فيه تراجع.
      </p>
      {error && (
        <p role="alert" className="text-sm font-semibold text-over-600">
          {error}
        </p>
      )}
      <Button
        size="lg"
        className="w-full !bg-over-600 hover:!bg-over-600"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await onDelete();
          } catch (err) {
            setError(err instanceof Error ? err.message : "تعذّر حذف المستخدم");
            setBusy(false);
          }
        }}
      >
        {busy ? "لحظة…" : "حذف نهائي"}
      </Button>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-ink-500">{label}</p>
      <p className="num font-display text-3xl font-bold text-teal-800">{value.toLocaleString("en-US")}</p>
    </Card>
  );
}

function CreateUser({ onCreate }: { onCreate: (phone: string, name: string, pw: string) => Promise<void> }) {
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [pw, setPw] = useState(tempPassword);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card className="space-y-3 p-4">
      <p className="font-bold">إنشاء مستخدم برقم جوال</p>
      <p className="text-xs text-ink-500">ينشأ مفعّلاً بدون رسالة تأكيد، ويدخل بالرمز المؤقت ثم يغيّره.</p>
      <form className="grid gap-3 sm:grid-cols-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setMsg(null);
        try { await onCreate(phone, name, pw); setMsg(`تم إنشاء ${name} — الرمز المؤقت: ${pw}`); setPhone(""); setName(""); setPw(tempPassword()); }
        catch (err) { setMsg(err instanceof Error ? err.message : "تعذّر الإنشاء"); } finally { setBusy(false); } }}>
        <Field label="رقم الجوال"><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" placeholder="05xxxxxxxx" className="text-left" /></Field>
        <Field label="الاسم"><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="الرمز المؤقت"><TextInput value={pw} onChange={(e) => setPw(e.target.value)} dir="ltr" className="text-left" /></Field>
        <Button type="submit" disabled={busy || !phone.trim() || !name.trim() || pw.length < 6}>{busy ? "لحظة…" : "إنشاء وتفعيل"}</Button>
      </form>
      {msg && <p role="status" className="text-sm font-semibold text-teal-800">{msg}</p>}
    </Card>
  );
}
