"use client";

import { useState } from "react";
import { IconChip } from "@/components/Icon";

export function UnlockForm() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/unlock", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "تعذّر الدخول");
      const next = new URLSearchParams(window.location.search).get("next");
      // نسمح فقط بمسارات داخلية
      window.location.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذّر الدخول");
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center bg-sand-50 px-6">
      <form onSubmit={submit} className="w-full max-w-xs text-center">
        <div className="mx-auto w-fit"><IconChip name="lock" size={24} className="!size-14" /></div>
        <h1 className="mt-4 text-lg font-bold text-ink-900">صفحة خاصة</h1>
        <p className="mt-1 text-sm text-ink-500">أدخل رمز الوصول للمتابعة.</p>
        <input
          type="password"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="current-password"
          autoFocus
          aria-label="رمز الوصول"
          className="mt-5 h-11 w-full rounded-xl border border-sand-200 bg-surface px-3 text-center text-base outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
        />
        {error && <p className="mt-2 text-sm font-semibold text-over-600">{error}</p>}
        <button
          type="submit"
          disabled={busy || !code}
          className="mt-4 h-11 w-full rounded-xl btn-primary text-sm font-semibold disabled:opacity-50"
        >
          {busy ? "…" : "دخول"}
        </button>
      </form>
    </main>
  );
}
