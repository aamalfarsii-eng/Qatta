"use client";
import { ask } from "@/lib/dialog";

import { useEffect, useState } from "react";
import type { Profile } from "@/types/budget";
import { SUGGESTION_STATUS, answerSuggestion, deleteSuggestion, listSuggestions, sendSuggestion, timeAgo, type Suggestion, type SuggestionStatus } from "@/lib/talk";
import { Button, Field, Segmented, TextInput, cx, inputCls } from "../ui";

const TONE: Record<SuggestionStatus, string> = { new: "text-teal-700", reviewing: "text-saffron-800", approved: "n-up", rejected: "n-down" };

/** اقتراحات الأعضاء للمالك: الكل يرسل، والمالك أو المدير يرد ويغيّر الحالة */
export function SuggestionsPanel({ eventId, profile, canAnswer }: { eventId: string; profile: Profile; canAnswer: boolean }) {
  const [list, setList] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = () =>
    listSuggestions(eventId)
      .then(setList)
      .catch((e) => setError(e instanceof Error ? e.message : "تعذّر التحميل"))
      .finally(() => setLoading(false));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  return (
    <div className="space-y-4">
      <form
        className="space-y-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return setError("اكتب عنوان الاقتراح");
          setBusy(true);
          setError(null);
          try {
            const s = await sendSuggestion(eventId, title, body);
            setList((l) => [s, ...l]);
            setTitle("");
            setBody("");
          } catch (err) {
            setError(err instanceof Error ? err.message : "ما انرسل");
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="text-xs text-ink-500">{canAnswer ? "تشوف هنا اقتراحات المشاركين وترد عليها." : "اقتراحك يوصل لصاحب الحدث، وتشوف رده هنا."}</p>
        <TextInput value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="عنوان الاقتراح، مثلاً: نغيّر الفندق" />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={2} placeholder="التفاصيل (اختياري)" className={cx(inputCls, "h-auto py-2")} />
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? "لحظة…" : "أرسل الاقتراح"}
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-xs text-over-600">
          {error}
        </p>
      )}
      {loading && <p className="text-center text-xs text-ink-500">لحظة…</p>}
      {!loading && !list.length && <p className="py-4 text-center text-sm text-ink-500">ما فيه اقتراحات بعد.</p>}

      <ul className="divide-y divide-sand-100">
        {list.map((s) => (
          <li key={s.id} className="py-3">
            <button className="flex w-full items-start gap-2 text-right" onClick={() => setOpen(open === s.id ? null : s.id)}>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-ink-900">{s.title}</p>
                <p className="text-2xs text-ink-500">
                  {s.authorId === profile.id ? "أنت" : s.authorName}، {timeAgo(s.createdAt)}
                </p>
              </div>
              <span className={cx("shrink-0 text-xs", TONE[s.status])}>{SUGGESTION_STATUS[s.status]}</span>
            </button>
            {open === s.id && (
              <div className="mt-2 space-y-2">
                {s.body && <p className="whitespace-pre-wrap text-sm text-ink-700">{s.body}</p>}
                {s.reply && !canAnswer && <p className="rounded-xl bg-sand-50 px-3 py-2 text-sm text-ink-700">الرد: {s.reply}</p>}
                {canAnswer && <AnswerForm s={s} onSaved={(next) => setList((l) => l.map((x) => (x.id === s.id ? next : x)))} />}
                {(canAnswer || (s.authorId === profile.id && s.status === "new")) && (
                  <button
                    className="text-2xs text-over-600 hover:underline"
                    onClick={async () => {
                      if (!(await ask("حذف الاقتراح؟"))) return;
                      deleteSuggestion(s.id)
                        .then(() => setList((l) => l.filter((x) => x.id !== s.id)))
                        .catch(() => setError("تعذّر الحذف"));
                    }}
                  >
                    حذف
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function AnswerForm({ s, onSaved }: { s: Suggestion; onSaved: (next: Suggestion) => void }) {
  const [status, setStatus] = useState<SuggestionStatus>(s.status);
  const [reply, setReply] = useState(s.reply ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-2 rounded-xl bg-sand-50 p-3">
      <Field group label="الحالة">
        <Segmented value={status} onChange={setStatus} options={(Object.keys(SUGGESTION_STATUS) as SuggestionStatus[]).map((k) => ({ value: k, label: SUGGESTION_STATUS[k] }))} />
      </Field>
      <textarea value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} rows={2} placeholder="ردك (اختياري)" className={cx(inputCls, "h-auto py-2")} />
      <Button
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await answerSuggestion(s.id, status, reply);
            onSaved({ ...s, status, reply: reply.trim() || null });
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "لحظة…" : "حفظ الرد"}
      </Button>
    </div>
  );
}
