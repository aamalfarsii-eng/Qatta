"use client";
import { useEffect, useRef, useState } from "react";
import type { PhotoStore } from "@/lib/photoStore";
import { ask } from "@/lib/dialog";
import type { EventBundle } from "@/types/budget";
import type { ProjectRole, ProjectTask } from "@/types/project";
import { canApprove, newTask, today } from "@/lib/project";
import { MAX_SNAG_PHOTOS, SNAG_PREFIX, addSnagPhoto, removeSnagPhoto, snagPhotos, snagReport, snagState, snagStateLabel, snagSummary, snagTitle, sortSnags } from "@/lib/snags";
import { getLang, t as tr } from "@/lib/i18n";
import { printHtml, tablePrintHtml } from "@/lib/tableExport";
import { Button, Card, Field, Select, TextInput, cx } from "../ui";
import { Icon } from "../Icon";

/** الاستلام والعيوب: ملاحظات تُسجّل وقت الاستلام، يصلحها المسؤول، ويعتمدها المشرف، ومحضر للطباعة */
export function Snags({ photos, bundle, tasks, role, actorName, mine, commit, nextSort }: {
  photos?: PhotoStore;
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
  const [uploading, setUploading] = useState<string | null>(null);
  const pick = useRef<{ task: ProjectTask; stage: "before" | "after" } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const choose = (task: ProjectTask, stage: "before" | "after") => { pick.current = { task, stage }; fileRef.current?.click(); };
  const onFile = async (file: File | undefined) => {
    const target = pick.current; pick.current = null;
    if (!file || !target || !photos) return;
    setUploading(target.task.id);
    try {
      const path = await photos.upload(file);
      const fresh = tasks.find((x) => x.id === target.task.id) ?? target.task;
      await commit({ ...addSnagPhoto(fresh, target.stage, path), updatedAt: now() });
    } catch { /* الرفع فشل: تبقى الملاحظة كما هي */ } finally { setUploading(null); if (fileRef.current) fileRef.current.value = ""; }
  };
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
      {photos && <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="اختيار صورة الملاحظة" onChange={(e) => void onFile(e.target.files?.[0])} />}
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
          <Field label="تفاصيل (اختياري)" hint="المكان بالضبط. أضف صور قبل وبعد من الملاحظة بعد حفظها."><TextInput maxLength={500} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></Field>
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
                  {photos && <SnagPhotoStrip task={t} photos={photos} canEdit={responsible || approve} busy={uploading === t.id} onAdd={(stage) => choose(t, stage)} onRemove={async (id) => { if (await ask("حذف هذه الصورة من الملاحظة؟")) void run({ ...removeSnagPhoto(t, id), updatedAt: now() }); }} />}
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

function SnagPhotoStrip({ task, photos, canEdit, busy, onAdd, onRemove }: { task: ProjectTask; photos: PhotoStore; canEdit: boolean; busy: boolean; onAdd: (stage: "before" | "after") => void; onRemove: (id: string) => void }) {
  const list = snagPhotos(task);
  const full = list.length >= MAX_SNAG_PHOTOS;
  const st = snagState(task);
  if (!list.length && !canEdit) return null;
  return (
    <span className="mt-1.5 block space-y-1.5">
      {list.length > 0 && (
        <span className="flex flex-wrap gap-1.5">
          {list.map((p) => <SnagThumb key={p.id} path={p.path} stage={p.stage} photos={photos} onRemove={canEdit && st !== "closed" ? () => onRemove(p.id) : undefined} />)}
        </span>
      )}
      {canEdit && st !== "closed" && (
        <span className="flex flex-wrap gap-1.5">
          {busy ? <span className="text-xs text-ink-500">جارٍ رفع الصورة…</span> : !full ? (
            <>
              <button type="button" className="press inline-flex items-center gap-1 rounded-full border border-sand-200 px-2.5 py-1 text-2xs font-bold text-ink-700" onClick={() => onAdd("before")}><Icon name="camera" size={13} /> صورة قبل</button>
              {st !== "open" || list.some((p) => p.stage === "before") ? <button type="button" className="press inline-flex items-center gap-1 rounded-full border border-sand-200 px-2.5 py-1 text-2xs font-bold text-ink-700" onClick={() => onAdd("after")}><Icon name="camera" size={13} /> صورة بعد</button> : null}
            </>
          ) : <span className="text-2xs text-ink-500">{`الحد ${MAX_SNAG_PHOTOS} صور للملاحظة`}</span>}
        </span>
      )}
    </span>
  );
}

function SnagThumb({ path, stage, photos, onRemove }: { path: string; stage: "before" | "after"; photos: PhotoStore; onRemove?: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true; let made: string | null = null;
    photos.open(path).then((u) => { if (!alive) { if (u.startsWith("blob:")) URL.revokeObjectURL(u); return; } if (u.startsWith("blob:")) made = u; setUrl(u); }).catch(() => {});
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [path, photos]);
  // «بعد» وحدها تعني «خلال» في القاموس، فالتسمية تُكتب بلغة الواجهة مباشرة
  const en = getLang() === "en";
  const label = stage === "before" ? (en ? "Before" : "قبل") : (en ? "After" : "بعد");
  return (
    <span className="relative inline-block">
      <a href={url ?? undefined} target="_blank" rel="noreferrer" aria-label={stage === "before" ? "صورة قبل" : "صورة بعد"} className="block size-14 overflow-hidden rounded-xl bg-sand-100">
        {url && <img src={url} alt="" className="size-full object-cover" />}
      </a>
      <span className={cx("absolute bottom-0.5 start-0.5 rounded-full px-1.5 text-2xs font-bold text-white", stage === "before" ? "bg-over-600/85" : "bg-save-600/85")}>{label}</span>
      {onRemove && <button type="button" aria-label={stage === "before" ? "حذف صورة قبل" : "حذف صورة بعد"} onClick={onRemove} className="absolute -end-1 -top-1 grid size-5 place-items-center rounded-full bg-ink-900 text-2xs text-white">✕</button>}
    </span>
  );
}
