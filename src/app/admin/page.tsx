"use client";

// لوحة الأدمن: إحصاءات التطبيق ومستخدموه — تظهر فقط لأرقام جدول app_admins في Supabase.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { AdminOverview } from "@/types/budget";
import { formatDate } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";
import { getStorage } from "@/lib/storage";
import { Card, EmptyState } from "@/components/ui";

type State = { kind: "loading" } | { kind: "denied"; reason: string } | { kind: "ready"; data: AdminOverview };

export default function AdminPage() {
  const storage = useMemo(() => getStorage(), []);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [q, setQ] = useState("");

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
      <header className="safe-top rounded-b-[32px] bg-[radial-gradient(120%_90%_at_85%_0%,#1d8077_0%,#0c3a37_55%,#072624_100%)] px-5 pb-12 pt-6 text-white">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-3xl font-bold">لوحة الأدمن</h1>
          <Link href="/" className="press rounded-full bg-white/10 px-4 py-2 text-sm font-semibold shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] hover:bg-white/20">
            رجوع للتطبيق
          </Link>
        </div>
        <p className="mt-2 text-sm text-teal-100">مستخدمو حسبة — منفصلة عن حسابات AllinLingo.</p>
      </header>

      <main className="stagger -mt-8 space-y-4 px-4">
        {state.kind === "loading" && <Card className="p-6 text-center text-sm text-ink-500">جارٍ التحميل…</Card>}
        {state.kind === "denied" && (
          <EmptyState icon="🔒" title="ما تقدر تدخل هذه الصفحة">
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

            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sand-100 px-4 py-3">
                <p className="font-bold">المستخدمون ({state.data.users.length})</p>
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="ابحث بالاسم أو الرقم"
                  aria-label="بحث في المستخدمين"
                  className="h-9 w-full rounded-xl border border-sand-200 bg-white/70 px-3 text-sm outline-none focus:border-teal-600 sm:w-60"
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
                      <div className="flex gap-4 text-xs text-ink-500">
                        <span>
                          سجّل <b className="text-ink-700">{formatDate(u.createdAt)}</b>
                        </span>
                        <span>
                          مناسباته <b className="num text-ink-700">{u.eventsOwned}</b>
                        </span>
                        <span>
                          مضاف في <b className="num text-ink-700">{u.eventsJoined}</b>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        )}
      </main>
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
