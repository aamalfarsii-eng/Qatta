"use client";
import { useState } from "react";
import type { EventBundle } from "@/types/budget";
import type { ProjectRole, ProjectTask } from "@/types/project";
import { canApprove, newTask, today } from "@/lib/project";
import { SNAG_PREFIX, snagReport, snagState, snagStateLabel, snagSummary, snagTitle, sortSnags } from "@/lib/snags";
import { getLang, t as tr } from "@/lib/i18n";
import { printHtml, tablePrintHtml } from "@/lib/tableExport";
import { Button, Card, Field, Select, TextInput, cx } from "../ui";
import { Icon } from "../Icon";

/** الاستلام والعيوب: ملاحظات تُسجّل وقت الاستلام، يصلحها المسؤول، ويعتمدها المشرف، ومحضر للطباعة */
export function Snags({ bundle, tasks, role, actorName, mine, commit, nextSort }: {
  bundle: EventBundle;
  tasks: ProjectTask[];
  role: ProjectRole;
  actorName: string;
  mine: string[];
  commit: (t: ProjectTask) => Promise<boolean>;
  nextSort: number;
}) {
  const day = today();
  const phases = bundle.event.phases ?? [];
  const people = bundle.participants.filter((p) => p.projectRole !== "viewer");
  const names = Object.fromEntries(bundle.participants.map((p) => [p.id, p.displayName]));
  const sum = snagSummary(tasks, day);
  const list = sortSnags(tasks, day);
  const approve = canApprove(role);
  const [draft, setDraft] = useState<{ title: string; phaseId: string; assigneeId: string; dueDate: string; notes: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (t: ProjectTask) => { setBusy(true); try { return await commit(t); } finally { setBusy(false); } };
  const now = () => new Date().toISOString();
  const handover = () => {
    const r = snagReport(tasks, phases, names, day);
    const s = snagSummary(tasks, day);
    printHtml(tablePrintHtml({
      title: bundle.event.name + " · " + tr("محضر الاستلام والملاحظات"),
      subtitle: tr(`التاريخ ${day} · ${s.total} ملاحظة · مفتوحة ${s.open} · بانتظار الاعتماد ${s.fixed} · معتمدة ${s.closed}`) + (s.readyForHandover ? " · " + tr("جاهز للاستلام النهائي") : ""),
      head: r.head.map((h) => tr(h)),
      rows: r.rows.map((row) => row.map((c, i) => (i === 5 ? tr(String(c)) : c))),
      lang: getLang(),
    }));
  };

  return (
    <Card className="space-y-3 p-4" aria-label="الاستلام والعيوب">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold">الاستلام والعيوب</p>
        <div className="flex gap-2">
          {sum.total > 0 && <Button size="sm" variant="secondary" onClick={handover}><Icon name="file" size={15} /> محضر PDF</Button>}
          {!draft && <Button size="sm" onClick={() => setDraft({ title: "", phaseId: "", assigneeId: "", dueDate: "", notes: "" })}><Icon name="plus" size={15} /> ملاحظة</Button>}
        </div>
      </div>
      {sum.total > 0 ? (
        <p className="text-xs text-ink-700">
          {`مفتوحة ${sum.open} · بانتظار الاعتماد ${sum.fixed} · معتمدة ${sum.closed}`}
          {sum.late > 0 && <span className="font-bold text-over-600">{` · متأخرة ${sum.late}`}</span>}
          {sum.readyForHandover && <span className="font-bold text-save-600"> · جاهز للاستلام النهائي</span>}
        </p>
      ) : !draft && <p className="text-xs text-ink-500">سجّل ملاحظات الاستلام (تسريب، شرخ، دهان…) مع المسؤول والموعد، وتابع إصلاحها حتى الاعتماد.</p>}

      {draft && (
        <div className="space-y-3 rounded-2xl border border-sand-200 p-3">
          <Field label="الملاحظة"><TextInput autoFocus maxLength={160} value={draft.title} placeholder="مثال: تسريب تحت مغسلة المطبخ" onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="المرحلة"><Select value={draft.phaseId} onChange={(e) => setDraft({ ...draft, phaseId: e.target.value })}><option value="">—</option>{phases.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</Select></Field>
            <Field label="المسؤول عن الإصلاح"><Select value={draft.assigneeId} onChange={(e) => setDraft({ ...draft, assigneeId: e.target.value })}><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}</Select></Field>
          </div>
          <Field label="موعد الإصلاح"><TextInput type="date" value={draft.dueDate} onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} /></Field>
          <Field label="تفاصيل (اختياري)" hint="المكان بالضبط. أرفق الصورة في محادثة المشروع."><TextInput maxLength={500} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></Field>
          <div className="flex gap-2">
            <Button disabled={!draft.title.trim() || busy} onClick={async () => {
              const ok = await run(newTask(bundle.event.id, { title: SNAG_PREFIX + draft.title.trim(), phaseId: draft.phaseId || null, assigneeId: draft.assigneeId || null, dueDate: draft.dueDate || null, notes: draft.notes.trim() || null, status: "active" }, nextSort));
              if (ok) setDraft(null);
            }}>حفظ الملاحظة</Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>إلغاء</Button>
          </div>
        </div>
      )}

      {list.length > 0 && (
        <ul className="divide-y divide-sand-100">
          {list.map((t) => {
            const st = snagState(t);
            const late = st === "open" && !!t.dueDate && t.dueDate < day;
            const responsible = approve || (!!t.assigneeId && mine.includes(t.assigneeId));
            return (
              <li key={t.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <b className={cx("block break-words", st === "closed" && "text-ink-500 line-through")}>{snagTitle(t)}</b>
                  <span className="block text-xs text-ink-500">
                    {[phases.find((p) => p.id === t.phaseId)?.title, t.assigneeId ? names[t.assigneeId] : null, t.dueDate].filter(Boolean).join(" · ")}
                  </span>
                  {t.notes && <span className="block break-words text-xs text-ink-500">{t.notes}</span>}
                  <span className={cx("mt-0.5 inline-block rounded-full px-2 py-0.5 text-2xs font-bold", late ? "bg-over-50 text-over-600" : st === "open" ? "bg-saffron-100 text-saffron-800" : st === "fixed" ? "bg-teal-50 text-teal-800" : "bg-save-50 text-save-600")}>
                    {late ? "متأخر" : snagStateLabel(st)}{st === "closed" && t.approvedBy ? " · " + t.approvedBy : ""}
                  </span>
                </span>
                <span className="flex shrink-0 flex-wrap gap-2">
                  {st === "open" && responsible && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run({ ...t, status: approve ? "done" : "review", ...(approve ? { doneAt: now(), approvedBy: actorName } : {}), updatedAt: now() })}>{approve ? "أُصلح واعتمد" : "تم الإصلاح"}</Button>}
                  {st === "fixed" && approve && <Button size="sm" disabled={busy} onClick={() => void run({ ...t, status: "done", doneAt: now(), approvedBy: actorName, updatedAt: now() })}>اعتماد</Button>}
                  {st !== "open" && approve && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run({ ...t, status: "active", doneAt: null, approvedBy: null, updatedAt: now() })}>إعادة فتح</Button>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
