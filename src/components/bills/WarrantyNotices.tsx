"use client";

import { useEffect, useState } from "react";
import { warrantyAlerts, warrantyKey, type WarrantyAlert } from "@/lib/alerts";
import { readAlertPrefs, type AlertPrefs } from "@/lib/alertPrefs";

export function useAlertPrefs(): AlertPrefs {
  const [p, set] = useState<AlertPrefs>(() => readAlertPrefs());
  useEffect(() => {
    const on = () => set(readAlertPrefs());
    window.addEventListener("qatta-alert-prefs", on);
    return () => window.removeEventListener("qatta-alert-prefs", on);
  }, []);
  return p;
}

/** ضمانات قريبة الانتهاء من الفواتير المحفوظة على هذا الجهاز (لا يُنشئ قاعدتها إن لم توجد) */
export function useWarranties(owner: string): WarrantyAlert[] {
  const [list, setList] = useState<WarrantyAlert[]>([]);
  useEffect(() => {
    if (!owner || typeof indexedDB === "undefined" || window.sessionStorage.getItem("qatta-demo") === "1") return;
    let live = true;
    const name = "hasba-bills-v1:" + owner;
    const load = () => void (async () => {
      if (typeof indexedDB.databases === "function" && !(await indexedDB.databases()).some((d) => d.name === name)) return;
      const bills = await import("@/lib/bills");
      const db = await bills.openArchive(owner);
      try {
        const rows = await bills.list(db);
        if (live) setList(warrantyAlerts(rows, bills.localDay()));
      } finally {
        db.close();
      }
    })().catch(() => undefined);
    load();
    window.addEventListener("bills-written", load);
    return () => {
      live = false;
      window.removeEventListener("bills-written", load);
    };
  }, [owner]);
  return list;
}

const SEEN = "qatta:warranty-seen:";
function readSeen(owner: string): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(SEEN + owner) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** ضمانات الفواتير للجرس: كل ضمان يُعدّ جديدًا مرة واحدة فقط، إلى أن يفتح صاحبه الجرس */
export function useBellWarranties(owner: string) {
  const prefs = useAlertPrefs();
  const all = useWarranties(owner);
  const [seen, setSeen] = useState<string[]>(() => (typeof window === "undefined" ? [] : readSeen(owner)));
  const list = prefs.warranty ? all : [];
  return {
    list,
    fresh: list.filter((w) => !seen.includes(warrantyKey(w))).length,
    markSeen: () => {
      if (!list.length) return;
      const now = list.map(warrantyKey);
      setSeen(now);
      try {
        window.localStorage.setItem(SEEN + owner, JSON.stringify(now));
      } catch {
        /* وضع التصفح الخاص */
      }
    },
  };
}

export const warrantyText = (days: number) =>
  days === 0 ? "ينتهي الضمان اليوم" : `ينتهي الضمان بعد ${days} ${days === 1 ? "يوم" : days <= 10 ? "أيام" : "يومًا"}`;

/** بطاقة الضمانات القريبة: داخل قسم الفواتير، ولعقود المشاريع داخل قسم المشاريع */
export function WarrantyList({ rows, max = 4, onMore }: { rows: { key: string; days: number; until: string; name: string; by: string; open: () => void }[]; max?: number; onMore?: () => void }) {
  if (!rows.length) return null;
  return (
    <div role="region" aria-label="ضمانات تنتهي قريبًا" className="my-3 rounded-2xl border border-saffron-500/40 bg-saffron-100/70 p-3">
      <h2 className="mb-1 !flex gap-1.5 !text-sm font-bold text-saffron-800"><span>ضمانات تنتهي قريبًا</span><span className="num">{rows.length}</span></h2>
      <ul className="divide-y divide-saffron-500/20">
        {rows.slice(0, max).map((w) => (
          <li key={w.key}>
            <button type="button" onClick={w.open} className="press flex min-h-11 w-full items-center justify-between gap-3 !rounded-none !bg-transparent !px-0 !py-2 text-start text-sm">
              <span className="min-w-0">
                <b className="block text-saffron-800">{warrantyText(w.days)}</b>
                <span className="block truncate text-xs text-ink-700">{w.name}{w.by ? " · " + w.by : ""}</span>
              </span>
              <bdi className="num shrink-0 text-xs text-ink-700">{w.until}</bdi>
            </button>
          </li>
        ))}
      </ul>
      {onMore && rows.length > max && <button type="button" onClick={onMore} className="press min-h-11 w-full !bg-transparent text-sm font-semibold !text-saffron-800">عرض الكل</button>}
    </div>
  );
}
