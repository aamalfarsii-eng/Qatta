"use client";

import { useEffect, useState } from "react";
import { FEEDBACK_STATUS, listFeedback, sendFeedback, timeAgo, type Feedback } from "@/lib/talk";
import { Button, canAutoFocus, cx, inputCls } from "../ui";

/** «اقترح علينا»: فكرة لتطوير حسبة تصل لصاحب التطبيق، ويوصلك إشعار لما تتغير حالتها */
export function FeedbackForm() {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<Feedback[]>([]);

  useEffect(() => {
    listFeedback().then(setMine).catch(() => {});
  }, [sent]);

  return (
    <div className="space-y-4">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!body.trim()) return setError("اكتب فكرتك");
          setBusy(true);
          setError(null);
          try {
            await sendFeedback(body);
            setBody("");
            setSent((v) => !v);
          } catch (err) {
            setError(err instanceof Error ? err.message : "ما انرسل");
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-ink-700">عندك فكرة تخلي حسبة أحسن، أو شي ضايقك؟ اكتبه هنا ويوصل لصاحب التطبيق مباشرة.</p>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={2000} placeholder="مثلاً: أبغى تنبيه قبل موعد الدفع بيومين" className={cx(inputCls, "h-auto py-2")} autoFocus={canAutoFocus()} />
        {error && (
          <p role="alert" className="text-xs text-over-600">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? "لحظة…" : "أرسل"}
        </Button>
      </form>
      {mine.length > 0 && (
        <div>
          <p className="mb-1 text-xs text-ink-500">اقتراحاتك السابقة</p>
          <ul className="divide-y divide-sand-100">
            {mine.map((f) => (
              <li key={f.id} className="py-2.5">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm text-ink-900">{f.body}</p>
                  <span className={cx("shrink-0 text-xs", f.status === "done" ? "n-up" : f.status === "reviewing" ? "text-saffron-800" : "text-teal-700")}>{FEEDBACK_STATUS[f.status]}</span>
                </div>
                {f.adminReply && <p className="mt-1 rounded-xl bg-sand-50 px-3 py-1.5 text-xs text-ink-700">الرد: {f.adminReply}</p>}
                <p className="mt-0.5 text-[10px] text-ink-500">{timeAgo(f.createdAt)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
