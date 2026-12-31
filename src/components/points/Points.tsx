"use client";

import { useEffect, useState } from "react";
import { t } from "@/lib/i18n";
import { getSupabase } from "@/lib/supabase";
import { POINT_NAMES, loadPoints, pointsText, type PointKind, type PointsRow } from "@/lib/points";
import { usePoints } from "@/lib/usePoints";
import { Button, Card, cx } from "../ui";

/** سعر الاستخدام داخل الزر أو جنبه. لا يظهر لمن لم تُفعّل له النقاط */
export function PointsCost({ kind, className }: { kind: PointKind; className?: string }) {
  const cost = usePoints()?.prices[kind];
  if (!cost) return null;
  return <span translate="no" className={cx("whitespace-nowrap rounded-full bg-black/15 px-2 py-0.5 text-xs font-bold", className)}>{pointsText(cost)}</span>;
}

/** سطر تحت زر الإنشاء: كم عنده الآن */
export function PointsLeft() {
  const p = usePoints();
  if (!p) return null;
  return <p translate="no" className="mt-2 text-center text-xs text-ink-500">{t("رصيدك {n}", { n: p.balance ? pointsText(p.balance) : t("صفر") })}</p>;
}

const day = (iso: string) => new Date(iso).toLocaleString(document.documentElement.lang === "en" ? "en-GB" : "ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** حسابي ← نقاطي: الرصيد، وسعر كل استخدام، وسجل كل نقطة دخلت أو طلعت */
export function PointsPanel({ onPick }: { onPick: (to: "sms" | "email" | "feedback") => void }) {
  const p = usePoints();
  const [rows, setRows] = useState<PointsRow[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState(false);
  const load = async (before?: string) => {
    setError(false);
    const { data, error: e } = (await getSupabase()?.rpc("my_points_log", { p_before: before ?? null })) ?? { data: null, error: true };
    if (e || !Array.isArray(data)) return setError(true);
    setRows((xs) => (before ? [...(xs ?? []), ...(data as PointsRow[])] : (data as PointsRow[])));
    setMore(data.length === 30);
  };
  useEffect(() => {
    void loadPoints().catch(() => undefined).then(() => load());
  }, []);
  if (!p) return null;
  return (
    <div className="space-y-3">
      <Card className="p-5 text-center">
        <p className="text-sm text-ink-500">رصيدك</p>
        <p className="num mt-1 font-display text-5xl font-bold text-teal-800">{p.balance.toLocaleString("en-US")}</p>
        <p className="mt-1 text-sm text-ink-700">نقطة</p>
        {p.gift ? (
          <Button className="mt-4 w-full" onClick={() => onPick(p.gift!.by === "phone" ? "sms" : "email")}>
            {t(p.gift.by === "phone" ? "أكد رقمك وخذ {n} هدية" : "أكد بريدك وخذ {n} هدية", { n: pointsText(p.gift.points) })}
          </Button>
        ) : (
          <Button variant="secondary" className="mt-4 w-full" onClick={() => onPick("feedback")}>اطلب زيادة نقاط</Button>
        )}
      </Card>
      <Card className="overflow-hidden">
        <p className="border-b border-sand-100 px-4 py-3 font-bold">كم يأخذ كل استخدام</p>
        <ul className="divide-y divide-sand-100">
          {(Object.keys(POINT_NAMES) as PointKind[]).filter((k) => p.prices[k]).map((k) => (
            <li key={k} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span>{t(POINT_NAMES[k])}</span>
              <b translate="no" className="shrink-0">{pointsText(p.prices[k]!)}</b>
            </li>
          ))}
        </ul>
        <p className="border-t border-sand-100 px-4 py-3 text-xs leading-relaxed text-ink-500">الباقي كله مجاني: إضافة المصاريف، والتعديل، والدخول برسالة. وإذا ما نجح الاستخدام ترجع نقاطك.</p>
      </Card>
      <Card className="overflow-hidden">
        <p className="border-b border-sand-100 px-4 py-3 font-bold">سجل النقاط</p>
        {error && <button type="button" className="w-full px-4 py-4 text-sm font-semibold text-over-600" onClick={() => void load()}>تعذّر تحميل السجل. اضغط للمحاولة مرة ثانية.</button>}
        {rows && !rows.length && <p className="px-4 py-6 text-center text-sm text-ink-500">ما فيه حركة إلى الآن.</p>}
        <ul className="divide-y divide-sand-100">
          {(rows ?? []).map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{t(POINT_NAMES[r.kind as PointKind] ?? r.kind)}</span>
                {r.note && <span translate="no" className="block truncate text-xs text-ink-700"><bdi>{r.note}</bdi></span>}
                <span translate="no" className="block text-xs text-ink-500">{day(r.created_at)}</span>
              </span>
              <span className="shrink-0 text-end">
                <b dir="ltr" className={cx("num text-base", r.state === "returned" ? "text-ink-500 line-through" : r.delta > 0 ? "text-save-600" : "text-ink-900")}>{r.delta > 0 ? "+" : "−"}{Math.abs(r.delta).toLocaleString("en-US")}</b>
                {r.state !== "done" && <span className="block text-xs text-ink-500">{r.state === "returned" ? "رجعت لك" : "جارٍ الاستخدام"}</span>}
              </span>
            </li>
          ))}
        </ul>
        {more && rows && <Button variant="ghost" className="w-full" onClick={() => void load(rows[rows.length - 1].created_at)}>الأقدم</Button>}
      </Card>
    </div>
  );
}
