"use client";

import { useEffect, useState } from "react";
import type { Participant, Profile } from "@/types/budget";
import { dmPeers } from "@/lib/talk";
import { ChatThread } from "./ChatThread";
import { Icon } from "../Icon";

/** الرسائل الخاصة: قائمة أعضاء الحدث أصحاب الحسابات، والضغط يفتح محادثة بينك وبينه فقط */
export function PrivateChats({
  eventId,
  profile,
  participants,
  initialPeer,
  highlightAt,
}: {
  eventId: string;
  profile: Profile;
  participants: Participant[];
  initialPeer?: string;
  highlightAt?: string;
}) {
  const [peers, setPeers] = useState<{ id: string; name: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [peerId, setPeerId] = useState<string | null>(initialPeer ?? null);

  useEffect(() => {
    let alive = true;
    dmPeers(eventId)
      .then((list) => alive && setPeers(list))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "تعذّر التحميل"));
    return () => {
      alive = false;
    };
  }, [eventId]);

  useEffect(() => {
    if (initialPeer) setPeerId(initialPeer);
  }, [initialPeer]);

  const peer = peerId ? (peers?.find((p) => p.id === peerId) ?? (peers ? { id: peerId, name: "عضو" } : null)) : null;

  if (error) return <p role="alert" className="py-6 text-center text-sm text-over-600">{error}</p>;
  if (!peers) return <p className="py-6 text-center text-xs text-ink-500">لحظة…</p>;

  if (peer) {
    return (
      <div className="space-y-3 drop-in">
        <div className="flex items-center gap-2">
          <button onClick={() => setPeerId(null)} className="press flex items-center gap-1 rounded-full px-2.5 py-1 text-sm text-teal-700 hover:bg-teal-50" aria-label="رجوع للرسائل الخاصة">
            <Icon name="back" size={16} />
            الخاص
          </button>
          <span className="flex items-center gap-1.5 text-sm font-bold text-ink-900">
            <Icon name="lock" size={15} />
            <span translate="no">{peer.name}</span>
          </span>
        </div>
        <ChatThread key={peer.id} eventId={eventId} profile={profile} participants={participants} canPin={false} isOwner={false} peer={peer} highlightAt={peer.id === initialPeer ? highlightAt : undefined} />
      </div>
    );
  }

  if (!peers.length) {
    return <p className="py-8 text-center text-sm text-ink-500">ما فيه أعضاء بحسابات تقدر تراسلهم على الخاص. أضف المشاركين بأرقام جوالاتهم، ولما يسجّلون يظهرون هنا.</p>;
  }

  return (
    <div className="space-y-2 tab-fade">
      <p className="text-xs text-ink-500">رسائل بينك وبين شخص واحد، ما يشوفها باقي المشاركين ولا صاحب الحدث.</p>
      <ul className="space-y-1.5">
        {peers.map((p) => (
          <li key={p.id}>
            <button onClick={() => setPeerId(p.id)} className="press flex w-full items-center gap-3 rounded-2xl border border-sand-200 bg-surface px-3 py-2.5 text-start hover:bg-teal-50">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-teal-50 text-sm font-bold text-teal-700" aria-hidden>
                {p.name.trim().charAt(0) || "؟"}
              </span>
              <span className="flex-1 text-sm font-bold text-ink-900" translate="no">{p.name}</span>
              <Icon name="chat" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
