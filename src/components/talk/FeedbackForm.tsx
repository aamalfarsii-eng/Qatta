"use client";

import { useEffect, useState } from "react";
import { FEEDBACK_STATUS, feedbackMailReady, myFeedback, sendFeedback, timeAgo, type Feedback } from "@/lib/talk";
import { looksLikeEmail, type EmailRecovery } from "@/lib/emailRecovery";
import { Button, Field, TextInput, canAutoFocus, cx, inputCls } from "../ui";

/** «اقترح علينا»: فكرة لتطوير حسبة تصل لصاحب التطبيق، ويوصلك الرد إشعارًا، وبالإيميل إن كتبت بريدك */
export function FeedbackForm({ recovery, repliesFirst = false }: { recovery?: EmailRecovery; repliesFirst?: boolean }) {
  const [body, setBody] = useState("");
  const [email, setEmail] = useState("");
  const [canMail, setCanMail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<Feedback[]>([]);

  useEffect(() => {
    myFeedback().then(setMine).catch(() => {});
  }, [sent]);
  useEffect(() => {
    feedbackMailReady().then(setCanMail).catch(() => {});
    // بريده المؤكد يظهر جاهزًا، ويقدر يمسحه إن ما يبغى الرد عليه
    recovery?.current().then((e) => e && setEmail((v) => v || e)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={cx("flex gap-4", repliesFirst ? "flex-col-reverse" : "flex-col")}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!body.trim()) return setError("اكتب فكرتك");
          if (canMail && email.trim() && !looksLikeEmail(email)) return setError("البريد غير صحيح. مثال: name@example.com");
          setBusy(true);
          setError(null);
          try {
            await sendFeedback(body, canMail ? email : "");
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
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={2000} placeholder="مثلاً: أبغى تنبيه قبل موعد الدفع بيومين" className={cx(inputCls, "h-auto py-2")} autoFocus={!repliesFirst && canAutoFocus()} />
        {canMail && (
          <Field label="بريدك (اختياري)" hint="يوصلك الرد داخل التطبيق، وعلى بريدك إن كتبته.">
            <TextInput type="email" inputMode="email" autoComplete="email" dir="ltr" className="text-left" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
          </Field>
        )}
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
          <p className="mb-1 text-xs text-ink-500">ملاحظاتك السابقة</p>
          <ul className="divide-y divide-sand-100">
            {mine.map((f) => (
              <li key={f.id} className="py-2.5">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm text-ink-900">{f.body}</p>
                  <span className={cx("shrink-0 text-xs", f.status === "done" ? "n-up" : f.status === "reviewing" ? "text-saffron-800" : "text-teal-700")}>{f.status === "new" && f.adminReply ? "تم الرد" : FEEDBACK_STATUS[f.status]}</span>
                </div>
                {f.adminReply && (
                  <div className="mt-2 rounded-xl bg-teal-50 px-3 py-2">
                    <p className="text-2xs font-bold text-teal-800">رد حسبة</p>
                    <p dir="auto" className="whitespace-pre-wrap text-sm text-ink-900">{f.adminReply}</p>
                  </div>
                )}
                <p className="mt-0.5 text-2xs text-ink-500">{timeAgo(f.createdAt)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
