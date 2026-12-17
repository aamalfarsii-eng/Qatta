"use client";

import { useEffect, useState } from "react";
import { FEEDBACK_STATUS, answerFeedback, listFeedback, timeAgo, type Feedback, type FeedbackStatus } from "@/lib/talk";
import { Button, Card, Segmented, cx, inputCls } from "../ui";

/** لوحة الأدمن: اقتراحات المستخدمين لتطوير حسبة، والرد عليها وتغيير حالتها */
export function AdminFeedback() {
  const [list, setList] = useState<Feedback[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<"open" | "all">("open");

  useEffect(() => {
    listFeedback()
      .then(setList)
      .catch((e) => setError(e instanceof Error ? e.message : "تعذّر التحميل"));
  }, []);

  const shown = (list ?? []).filter((f) => filter === "all" || f.status !== "done");
  const fresh = (list ?? []).filter((f) => f.status === "new").length;

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sand-100 px-4 py-3">
        <p className="font-bold">
          اقتراحات المستخدمين {fresh > 0 && <span className="num text-sm font-medium text-teal-700">({fresh} جديد)</span>}
        </p>
        <Segmented value={filter} onChange={setFilter} options={[{ value: "open", label: "المفتوحة" }, { value: "all", label: "الكل" }]} />
      </div>
      {error && <p className="px-4 py-3 text-sm text-over-600">{error}</p>}
      {list && !shown.length && <p className="px-4 py-6 text-center text-sm text-ink-500">ما فيه اقتراحات {filter === "open" ? "مفتوحة" : ""}.</p>}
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
              <span className={cx("shrink-0 text-xs", f.status === "done" ? "n-up" : f.status === "reviewing" ? "text-saffron-800" : "text-teal-700")}>{FEEDBACK_STATUS[f.status]}</span>
            </button>
            {open === f.id && <Answer f={f} onSaved={(next) => setList((l) => (l ?? []).map((x) => (x.id === f.id ? next : x)))} />}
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
      <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={2} maxLength={2000} placeholder="ردك يوصل للمستخدم كإشعار (اختياري)" className={cx(inputCls, "h-auto py-2")} />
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
        {busy ? "لحظة…" : "حفظ وإشعار المستخدم"}
      </Button>
    </div>
  );
}
