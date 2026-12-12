"use client";

// «مهامي»: المهام المسندة لي من كل المشاريع، المتأخرة أولاً
import { useEffect, useState } from "react";
import type { Profile } from "@/types/budget";
import type { MyTask } from "@/types/project";
import type { StorageAdapter } from "@/lib/storage";
import { formatDate } from "@/lib/format";
import { WORK_STATUS, isOverdue } from "@/lib/project";
import { Badge, Card, cx } from "../ui";

export function MyTasks({ profile, storage, onOpen, reloadKey }: { profile: Profile; storage: StorageAdapter; onOpen: (eventId: string) => void; reloadKey?: unknown }) {
  const [list, setList] = useState<MyTask[] | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let live = true;
    storage
      .listMyTasks(profile)
      .then((x) => live && setList(x))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
  }, [storage, profile, reloadKey]);

  const open = (list ?? []).filter((m) => m.task.status !== "done");
  if (!open.length) return null;
  const late = open.filter((m) => isOverdue(m.task)).length;
  const shown = showAll ? open : open.slice(0, 5);

  return (
    <Card className="p-4">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h2 className="title-md">مهامي</h2>
        <span className="text-xs text-ink-500">
          <span className="num">{open.length}</span> مفتوحة{late ? <span className="text-over-600">، <span className="num">{late}</span> متأخرة</span> : null}
        </span>
      </div>
      <ul className="divide-y divide-sand-100">
        {shown.map(({ task, eventId, eventName }) => {
          const overdue = isOverdue(task);
          return (
            <li key={task.id}>
              <button className="press flex w-full items-center gap-3 py-2.5 text-start" onClick={() => onOpen(eventId)}>
                <span className={cx("size-2.5 shrink-0 rounded-full", overdue ? "bg-over-600" : task.status === "review" ? "bg-saffron-500" : "bg-teal-700")} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{task.title}</span>
                  <span className="text-xs text-ink-500">
                    {eventName}
                    {task.dueDate && <span className={cx(overdue && "font-bold text-over-600")}>، {overdue ? "تأخرت، " : ""}{formatDate(task.dueDate)}</span>}
                  </span>
                </span>
                {(task.status === "review" || task.status === "paused") && <Badge tone={task.status === "review" ? "saffron" : "over"}>{WORK_STATUS[task.status]}</Badge>}
              </button>
            </li>
          );
        })}
      </ul>
      {open.length > 5 && (
        <button className="mt-1 text-sm font-semibold text-teal-700" onClick={() => setShowAll(!showAll)}>
          {showAll ? "أقل" : `عرض الكل (${open.length})`}
        </button>
      )}
    </Card>
  );
}
