"use client";
import { ask } from "@/lib/dialog";

import { useEffect, useRef, useState } from "react";
import type { Participant, Profile } from "@/types/budget";
import { deleteMessage, inThread, latestPinned, listMessages, nearestMessage, parseMentions, sendMessage, setPinned, splitMentions, subscribeMessages, timeAgo, uploadChatMedia, upsertMessage, type ChatAttachment, type ChatMessage } from "@/lib/talk";
import { compressImage } from "@/lib/media";
import { MessageMedia, VoiceRecorder } from "./ChatMedia";
import { Button, cx } from "../ui";
import { Icon } from "../Icon";

/** محادثة: عامة للحدث (itemId فارغ) أو تعليقات على بند */
export function ChatThread({
  eventId,
  itemId = null,
  profile,
  participants,
  canPin,
  isOwner,
  compact = false,
  highlightAt,
  peer = null,
}: {
  eventId: string;
  itemId?: string | null;
  profile: Profile;
  participants: Participant[];
  canPin: boolean;
  isOwner: boolean;
  compact?: boolean;
  /** وقت إشعار: نوصل لأقرب رسالة له ونبرزها لحظة */
  highlightAt?: string;
  /** محادثة خاصة مع هذا الشخص: نص فقط، بلا تثبيت ولا إشارات ولا مرفقات */
  peer?: { id: string; name: string } | null;
}) {
  const peerId = peer?.id ?? null;
  const dm = !!peerId;
  const [search,find]=useState("");
  const [more,hasMore]=useState(false),[paging,page]=useState(false);
  const generation=useRef(0);
  const beforeHeight=useRef(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [asAnnouncement, setAsAnnouncement] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const names = participants.map((p) => p.displayName);

  useEffect(() => {
    let alive = true;
    generation.current++;page(false);find("");setLoading(true);setMessages([]);hasMore(false);beforeHeight.current=0;
    listMessages(eventId, itemId, undefined, peerId)
      .then(list=>{if(alive){hasMore(list.length===300);setMessages(old=>Array.from(new Map([...list,...old].map(m=>[m.id,m])).values()).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)))}})
      .catch((e) => alive && setError(e instanceof Error ? e.message : "تعذّر التحميل"))
      .finally(() => alive && setLoading(false));
    const off = subscribeMessages(eventId, (change) => {
      if (change.type === "delete") setMessages((list) => list.filter((m) => m.id !== change.id));
      else if (inThread(change.message, { itemId, peerId, me: profile.id })) setMessages((list) => upsertMessage(list, change.message));
    });
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, itemId, peerId]);

  const listRef = useRef<HTMLDivElement>(null);
  const target = useRef(highlightAt);
  const [flash, setFlash] = useState<string | null>(null);

  useEffect(() => {
    // أول ما تجهز الرسائل وفيه إشعار: ننزل لرسالته بدل آخر المحادثة
    if(beforeHeight.current&&listRef.current){
     listRef.current.scrollTop=listRef.current.scrollHeight-beforeHeight.current;
     beforeHeight.current=0;return;
    }
    if(search.trim())return;
    if (target.current && !loading) {
      const hit = nearestMessage(messages, target.current);
      target.current = undefined;
      const el = hit && listRef.current?.querySelector<HTMLElement>(`[data-msg="${hit.id}"]`);
      if (hit && el) {
        el.scrollIntoView({ block: "center" });
        setFlash(hit.id);
        const t = setTimeout(() => setFlash(null), 2200);
        return () => clearTimeout(t);
      }
    }
    if (!target.current) endRef.current?.scrollIntoView({ block: "end" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, loading]);

  const norm=(v:string)=>v.toLowerCase().replace(/[أإآ]/g,"ا").replace(/[ً-ٟـ]/g,"").trim();
  const matches=search.trim()?messages.filter(m=>norm(m.authorName+" "+m.body).includes(norm(search))):messages;
  const pinned = itemId || dm ? null : latestPinned(messages);

  const send = async (attachment: ChatAttachment | null = null) => {
    const body = text.trim();
    if ((!body && !attachment) || busy) return;
    setBusy(true);
    setError(null);
    try {
      const m = dm
        ? await sendMessage({ eventId, body, mentions: [], recipientId: peerId })
        : await sendMessage({ eventId, itemId, body, mentions: parseMentions(body, participants), pinned: asAnnouncement && canPin && !itemId, attachment });
      setMessages((list) => upsertMessage(list, m));
      setText("");
      setAsAnnouncement(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ما انرسلت");
    } finally {
      setBusy(false);
    }
  };

  /** يرفع الصورة أو التسجيل ثم يرسله، والنص المكتوب يروح معه كتعليق */
  const sendMedia = async (make: () => Promise<ChatAttachment>, label: string) => {
    if (busy || uploading) return;
    setUploading(label);
    setError(null);
    try {
      const attachment = await make();
      setUploading(null);
      await send(attachment);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر الإرسال");
    } finally {
      setUploading(null);
    }
  };

  const pickPhoto = (file: File | undefined) => {
    if (!file) return;
    sendMedia(async () => {
      const { blob, width, height } = await compressImage(file);
      return uploadChatMedia(eventId, blob, "image", { width, height });
    }, "أرفع الصورة…");
  };

  const mention = (name: string) => {
    const tag = `@${name} `;
    setText((t) => (t && !t.endsWith(" ") ? `${t} ${tag}` : t + tag));
    setPicking(false);
    inputRef.current?.focus();
  };

  return (
    <div className="space-y-3">
      {pinned && (
        <div className="announce rounded-[18px] px-4 py-3">
          <div className="flex items-center gap-2 text-2xs text-ink-500">
            <Icon name="pin" size={15} />
            <span>إعلان من {pinned.authorName}</span>
            <span className="ms-auto">{timeAgo(pinned.createdAt)}</span>
          </div>
          {pinned.attachment && <MessageMedia attachment={pinned.attachment} />}
          {pinned.body.trim() && <p className="mt-1 whitespace-pre-wrap text-sm text-ink-900">{pinned.body}</p>}
          {canPin && (
            <button className="mt-1 text-2xs text-teal-700 hover:underline" onClick={() => setPinned(pinned.id, false).catch(() => setError("تعذّر إلغاء التثبيت"))}>
              إلغاء التثبيت
            </button>
          )}
        </div>
      )}

      {!!messages.length&&<div className="space-y-2">
       <input className="w-full rounded-xl border border-sand-200 bg-surface p-3 text-base" type="search" placeholder="البحث في الرسائل المحمّلة أو باسم المرسل" aria-label="بحث المحادثة" value={search} onChange={e=>{find(e.target.value);if(listRef.current)listRef.current.scrollTop=0}}/>
       {!!search.trim()&&<p className="text-xs">النتائج · {matches.length}</p>}
       {more&&<button className="p-2 text-sm font-bold text-teal-700" disabled={paging} onClick={async()=>{
        const current=generation.current;page(true);
        try{
         const older=await listMessages(eventId,itemId,messages[0],peerId);
         if(current!==generation.current||!listRef.current)return;
         if(older.length&&!search.trim())beforeHeight.current=listRef.current.scrollHeight-listRef.current.scrollTop;
         setMessages(prev=>[...older,...prev]);hasMore(older.length===300);
        }catch{setError("تعذّر تحميل الرسائل الأقدم")}finally{if(current===generation.current)page(false)}
       }}>{paging?"جارٍ التحميل…":"تحميل الرسائل الأقدم"}</button>}
      </div>}
      <div ref={listRef} className={cx("space-y-2 overflow-y-auto", compact ? "max-h-[45dvh]" : "max-h-[60dvh] min-h-[30dvh]")}>
        {loading && <p className="py-6 text-center text-xs text-ink-500">لحظة…</p>}
        {!loading && !messages.length && (
          <p className="py-8 text-center text-sm text-ink-500">{dm ? `محادثة خاصة مع ${peer?.name ?? ""}. ما يشوفها غيركم.` : itemId ? "ما فيه تعليقات على هذا البند بعد." : "ابدأ الكلام مع المشاركين. اكتب @ واسم الشخص عشان يوصله تنبيه."}</p>
        )}
        {matches.map((m) => {
          const mine = m.authorId === profile.id;
          return (
            <div key={m.id} data-msg={m.id} className={cx("flex", mine ? "justify-start" : "justify-end")}>
              <div className={cx("bubble max-w-[85%] rounded-[18px] px-3.5 py-2", mine ? "bubble-mine rounded-es-md" : "bubble-other rounded-ee-md", flash === m.id && "msg-flash")}>
                {!mine && <p className="text-2xs text-teal-700">{m.authorName || "مشارك"}</p>}
                {m.attachment && <MessageMedia attachment={m.attachment} />}
                {m.body.trim() && (
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">
                    {splitMentions(m.body, names).map((part, i) => (part.mention ? <span key={i} className="text-teal-700">{part.text}</span> : <span key={i}>{part.text}</span>))}
                  </p>
                )}
                <div className="mt-0.5 flex items-center gap-2 text-2xs text-ink-500">
                  {m.pinned && <span aria-label="مثبت"><Icon name="pin" size={13} /></span>}
                  <span>{timeAgo(m.createdAt)}</span>
                  {m.editedAt && <span>معدّلة</span>}
                  {canPin && !itemId && !dm && !m.pinned && (
                    <button className="hover:text-teal-700" onClick={() => setPinned(m.id, true).catch(() => setError("تعذّر التثبيت"))}>
                      تثبيت
                    </button>
                  )}
                  {(mine || (isOwner && !dm)) && (
                    <button
                      className="hover:text-over-600"
                      onClick={async () => {
                        if (!(await ask("حذف الرسالة؟"))) return;
                        deleteMessage(m.id, m.attachment?.path)
                          .then(() => setMessages((list) => list.filter((x) => x.id !== m.id)))
                          .catch(() => setError("تعذّر الحذف"));
                      }}
                    >
                      حذف
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {uploading && <p className="text-xs text-ink-500" aria-live="polite">{uploading}</p>}
      {error && (
        <p role="alert" className="text-xs text-over-600">
          {error}
        </p>
      )}

      <div className="composer rounded-[20px] p-2">
        {picking && (
          <div className="flex flex-wrap gap-1.5 px-1 pb-2">
            {participants
              .filter((p) => p.displayName.trim() && !p.removedAt)
              .map((p) => (
                <button key={p.id} onClick={() => mention(p.displayName.trim())} className="rounded-full bg-sand-100 px-2.5 py-1 text-xs hover:bg-teal-50">
                  @{p.displayName}
                </button>
              ))}
          </div>
        )}
        <textarea
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          rows={2}
          maxLength={2000}
          placeholder={dm ? `رسالة خاصة إلى ${peer?.name ?? ""}…` : itemId ? "اكتب تعليقك على البند…" : asAnnouncement ? "نص الإعلان يوصل لكل المشاركين…" : "اكتب رسالتك…"}
          className="block w-full resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-ink-500"
        />
        <div className="flex items-center gap-2 px-1">
          {!dm && (<>
          <button onClick={() => setPicking((v) => !v)} className="press rounded-full px-2.5 py-1 text-sm text-teal-700 hover:bg-teal-50" aria-label="إشارة لمشارك">
            @
          </button>
          <button onClick={() => fileRef.current?.click()} disabled={!!uploading || busy} className="press rounded-full px-2.5 py-1 text-sm text-teal-700 hover:bg-teal-50 disabled:opacity-40" aria-label="إرسال صورة">
            📷
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              pickPhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <VoiceRecorder
            disabled={!!uploading || busy}
            onError={setError}
            onDone={(blob, seconds) => sendMedia(() => uploadChatMedia(eventId, blob, "audio", { seconds }), "أرفع التسجيل…")}
          />
          {canPin && !itemId && (
            <label className="flex items-center gap-1.5 text-xs text-ink-700">
              <input type="checkbox" checked={asAnnouncement} onChange={(e) => setAsAnnouncement(e.target.checked)} className="accent-teal-700" />
              إعلان مثبت
            </label>
          )}
          </>)}
          <Button size="sm" className="ms-auto" disabled={!text.trim() || busy} onClick={() => send()}>
            {busy ? "…" : "إرسال"}
          </Button>
        </div>
      </div>
    </div>
  );
}

