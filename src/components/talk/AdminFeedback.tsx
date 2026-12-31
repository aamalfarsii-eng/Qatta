"use client";

import { useEffect, useState } from "react";
import { FEEDBACK_STATUS, answerFeedback, feedbackMailStates, listFeedback, timeAgo, type Feedback, type FeedbackMailState, type FeedbackStatus } from "@/lib/talk";
import { Button, Card, Segmented, cx, inputCls } from "../ui";

/** لوحة الأدمن: ملاحظات المستخدمين لتطوير حسبة، والرد عليها وتغيير حالتها */
const MAIL_STATE: Record<FeedbackMailState, string> = { queued: "الإيميل في الطريق", sending: "الإيميل في الطريق", sent: "انرسل بالإيميل", failed: "ما انرسل الإيميل. راسله من بريدك" };

export function AdminFeedback() {
  const [mail, setMail] = useState<Record<string, FeedbackMailState>>({});
  const readMail = () => void feedbackMailStates().then(setMail).catch(() => {});
  const [list, setList] = useState<Feedback[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<"open" | "all">("open");

  useEffect(() => {
    readMail();
    listFeedback()
      .then(setList)
      .catch((e) => setError(e instanceof Error ? e.message : "تعذّر التحميل"));
  }, []);

  const shown = (list ?? []).filter((f) => filter === "all" || f.status !== "done");
  const fresh = (list ?? []).filter((f) => f.status === "new" && !f.adminReply).length;

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sand-100 px-4 py-3">
        <p className="font-bold">
          ملاحظات المستخدمين {fresh > 0 && <span className="num text-sm font-medium text-teal-700">({fresh} جديد)</span>}
        </p>
        <Segmented value={filter} onChange={setFilter} options={[{ value: "open", label: "المفتوحة" }, { value: "all", label: "الكل" }]} />
      </div>
      {error && <p className="px-4 py-3 text-sm text-over-600">{error}</p>}
      {list && !shown.length && <p className="px-4 py-6 text-center text-sm text-ink-500">ما فيه ملاحظات {filter === "open" ? "مفتوحة" : ""}.</p>}
      <ul className="divide-y divide-sand-100">
        {shown.map((f) => (
          <li key={f.id} className="px-4 py-3">
            <button className="flex w-full items-start gap-3 text-start" onClick={() => setOpen(open === f.id ? null : f.id)}>
              <div className="min-w-0 flex-1">
                <p className={cx("whitespace-pre-wrap text-sm text-ink-900", open !== f.id && "line-clamp-2")}>{f.body}</p>
                <p className="mt-0.5 text-2xs text-ink-500">
                  {f.userName || "مستخدم"}، {timeAgo(f.createdAt)}
                </p>
              </div>
              <span className="flex shrink-0 flex-col items-end gap-1.5">
              <span className={cx("text-xs", f.status === "done" ? "n-up" : f.status === "reviewing" ? "text-saffron-800" : "text-teal-700")}>{f.status === "new" && f.adminReply ? "تم الرد" : FEEDBACK_STATUS[f.status]}</span>
              <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">{f.adminReply ? "تعديل الرد" : "رد"}</span>
              </span>
            </button>
            {f.adminReply && open !== f.id && <p dir="auto" className="mt-2 line-clamp-2 rounded-xl bg-sand-50 px-3 py-1.5 text-xs text-ink-700">{f.adminReply}</p>}
            {f.adminReply && f.contactEmail && mail[f.id] && <p className={cx("mt-1 text-2xs", mail[f.id] === "failed" ? "text-over-600" : "text-ink-500")}>{MAIL_STATE[mail[f.id]]}</p>}
            {open === f.id && <Answer f={f} onSaved={(next) => {
              setList((l) => (l ?? []).map((x) => (x.id === f.id ? next : x)));
              setOpen(null);
              // الإرسال يصير بعد الحفظ بلحظات
              for (const ms of [500, 4000, 12000]) setTimeout(readMail, ms);
            }} />}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Answer({ f, onSaved }: { f: Feedback; onSaved: (next: Feedback) => void }) {
  const [status, setStatus] = useState<FeedbackStatus>(f.status);
  const [reply, setReply] = useState(f.adminReply ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-3 space-y-2 rounded-xl bg-sand-50 p-3">
      <Segmented value={status} onChange={setStatus} options={(Object.keys(FEEDBACK_STATUS) as FeedbackStatus[]).map((k) => ({ value: k, label: FEEDBACK_STATUS[k] }))} />
      <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3} maxLength={2000} aria-label="ردك" placeholder="اكتب ردك" className={cx(inputCls, "h-auto py-2")} />
      <p className="text-xs text-ink-500">
        {f.contactEmail ? <>يوصله الرد في التطبيق وعلى بريده <a dir="ltr" className="font-semibold text-teal-800 underline" href={`mailto:${f.contactEmail}`}>{f.contactEmail}</a></> : "ما كتب بريده، فالرد يوصله في التطبيق فقط."}
      </p>
      {error && <p className="text-xs text-over-600">{error}</p>}
      <Button
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await answerFeedback(f.id, status, reply);
            onSaved({ ...f, status, adminReply: reply.trim() || null });
          } catch (e) {
            setError(e instanceof Error ? e.message : "تعذّر الحفظ");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "لحظة…" : reply.trim() && reply.trim() !== (f.adminReply ?? "") ? "إرسال الرد" : "حفظ"}
      </Button>
    </div>
  );
}
