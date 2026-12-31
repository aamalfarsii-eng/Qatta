"use client";

import { useEffect, useState } from "react";
import { listNotifications, markAllRead, markRead, notificationFocus, subscribeNotifications, timeAgo, unreadCount, type AppNotification, type TalkFocus } from "@/lib/talk";
import { Button, Sheet, cx } from "../ui";
import { Glyph, Icon } from "../Icon";
import { useBellWarranties, warrantyText } from "../bills/WarrantyNotices";
import { isFresh } from "@/lib/eventsCache";

// آخر قائمة لهذا الحساب: يبقى عدد الجرس ثابتًا عند الرجوع من حدث، ولا نعيد الطلب إن وصل قبل ثوانٍ
let last: { userId: string; list: AppNotification[]; at: number } | null = null;

const ICON: Record<AppNotification["kind"], string> = {
  mention: "@",
  announcement: "📌",
  comment: "💬",
  message: "✉",
  dm: "🔒",
  suggestion: "💡",
  suggestion_status: "💡",
  feedback_status: "✉️",
  join: "👤",
  remind: "⏰",
  points: "🪙",
};

/** جرس الإشعارات داخل التطبيق: الإشارات والإعلانات والاقتراحات وردود الأدمن */
export function NotificationsBell({ userId, onOpenEvent, onOpenFeedback, onOpenPoints, onOpenBills }: { onOpenBills?: () => void; onOpenPoints?: () => void; userId: string; onOpenFeedback?: () => void; onOpenEvent: (id: string, focus?: TalkFocus) => void }) {
  const [list, setList] = useState<AppNotification[]>(() => (last?.userId === userId ? last.list : []));
  const [open, setOpen] = useState(false);
  const [onlyUnread,filter]=useState(false);
  const unread = unreadCount(list);
  const bills = useBellWarranties(userId);
  const warranties = onOpenBills ? bills.list : [];
  const badge = unread + (onOpenBills ? bills.fresh : 0);

  useEffect(() => {
    let alive = true;
    if (last?.userId !== userId || !isFresh(last.at))
      listNotifications()
        .then((l) => {
          last = { userId, list: l, at: Date.now() };
          if (alive) setList(l);
        })
        .catch(() => {});
    const off = subscribeNotifications(userId, (n) => setList((l) => (l.some((x) => x.id === n.id) ? l : [n, ...l])));
    return () => {
      alive = false;
      off();
    };
  }, [userId]);

  useEffect(() => {
    if (last?.userId === userId) last.list = list;
  }, [list, userId]);

  const readAll = () => {
    const now = new Date().toISOString();
    setList((l) => l.map((n) => (n.readAt ? n : { ...n, readAt: now })));
    markAllRead().catch(() => {});
  };

  return (
    <>
      <button
        onClick={() => { setOpen(true); bills.markSeen(); }}
        className="head-btn press"
        aria-label={badge ? `الإشعارات، ${badge} جديد` : "الإشعارات"}
      >
        <BellIcon />
        {badge > 0 && <span className="bell-dot num absolute -end-1 -top-1 rounded-full bg-saffron-500 px-1 text-center text-white">{badge > 9 ? "9+" : badge}</span>}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="الإشعارات">
        <div className="space-y-3">
          {!!list.length&&<button className="rounded-xl bg-teal-50 p-2 text-sm font-bold text-teal-900" aria-pressed={onlyUnread} onClick={()=>filter(v=>!v)}>{onlyUnread?"عرض الكل":"غير المقروءة فقط ("+unread+")"}</button>}
          {onlyUnread&&list.length>0&&!unread&&<p>قرأت كل الإشعارات.</p>}
          {!list.length && !warranties.length && <p className="py-8 text-center text-sm text-ink-500">ما فيه إشعارات. لما أحد يشير لك أو يرد على ملاحظتك، يوصلك هنا.</p>}
          {unread > 0 && (
            <Button size="sm" variant="ghost" onClick={readAll}>
              تعليم الكل كمقروء
            </Button>
          )}
          <ul className="divide-y divide-sand-100">
            {!onlyUnread && warranties.map((w) => (
              <li key={"w" + w.billId + w.product + w.until}>
                <button type="button" className="flex w-full items-start gap-3 py-3 text-start" onClick={() => { setOpen(false); onOpenBills?.(); }}>
                  <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-saffron-100 text-sm text-saffron-800">
                    <Icon name="receipt" size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-ink-900">{warrantyText(w.days)}</span>
                    <span className="mt-0.5 block truncate text-xs text-ink-500">{w.product}{w.vendor ? " · " + w.vendor : ""}</span>
                  </span>
                </button>
              </li>
            ))}
            {list.filter(n=>!onlyUnread||!n.readAt).map((n) => (
              <li key={n.id}>
                <button
                  className={cx("flex w-full items-start gap-3 py-3 text-start", n.readAt && "opacity-60")}
                  onClick={() => {
                    if (!n.readAt) {
                      setList((l) => l.map((x) => (x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x)));
                      markRead(n.id).catch(() => {});
                    }
                    if (n.eventId) {
                      setOpen(false);
                      onOpenEvent(n.eventId, notificationFocus(n) ?? undefined);
                    } else if (n.kind === "feedback_status" && onOpenFeedback) {
                      setOpen(false);
                      onOpenFeedback();
                    } else if (n.kind === "points" && onOpenPoints) {
                      setOpen(false);
                      onOpenPoints();
                    }
                  }}
                >
                  <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-teal-50 text-sm text-teal-700">
                    <Glyph e={ICON[n.kind]} size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-ink-900">{n.title}</span>
                    {n.body && <span className="mt-0.5 block truncate text-xs text-ink-500">{n.body}</span>}
                    <span className="mt-0.5 block text-2xs text-ink-500">{timeAgo(n.createdAt)}</span>
                  </span>
                  {!n.readAt && <span aria-hidden className="mt-2 h-2 w-2 shrink-0 rounded-full bg-saffron-500" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Sheet>
    </>
  );
}

function BellIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 9.5a6 6 0 1 1 12 0c0 4.2 1.6 5.8 2.2 6.4a.6.6 0 0 1-.4 1H4.2a.6.6 0 0 1-.4-1C4.4 15.3 6 13.7 6 9.5Z" />
      <path d="M10 20a2.2 2.2 0 0 0 4 0" />
    </svg>
  );
}

