"use client";

import { useEffect, useRef, useState } from "react";
import { formatSeconds, mediaUrl, type ChatAttachment } from "@/lib/talk";
import { recorderMime } from "@/lib/media";
import { cx } from "../ui";
import { Icon } from "../Icon";

/** عرض المرفق داخل الفقاعة: صورة تنفتح كبيرة، أو مشغّل صوت */
export function MessageMedia({ attachment }: { attachment: ChatAttachment }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    mediaUrl(attachment.path)
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [attachment.path]);

  if (failed) return <p className="text-xs text-ink-500"><Icon name={attachment.kind === "audio" ? "mic" : "camera"} size={12} /> {attachment.kind === "audio" ? "ما قدرت أفتح التسجيل" : "ما قدرت أفتح الصورة"}</p>;

  if (attachment.kind === "audio") {
    return (
      <div className="flex min-w-[210px] items-center gap-2 py-1">
        <Icon name="mic" size={16} />
        {url ? <audio src={url} controls preload="metadata" className="h-9 w-full max-w-[240px]" /> : <span className="h-9 flex-1 animate-pulse rounded-full bg-sand-100" />}
        {attachment.meta.seconds ? <span className="text-2xs text-ink-500 tabular-nums">{formatSeconds(attachment.meta.seconds)}</span> : null}
      </div>
    );
  }

  const ratio = attachment.meta.width && attachment.meta.height ? `${attachment.meta.width} / ${attachment.meta.height}` : "4 / 3";
  return (
    <>
      <button onClick={() => url && setOpen(true)} className="my-1 block overflow-hidden rounded-[14px] bg-sand-100" style={{ aspectRatio: ratio, width: "min(240px, 60vw)" }} aria-label="فتح الصورة">
        {url && <img src={url} alt="صورة مرسلة" loading="lazy" className="h-full w-full object-cover" />}
      </button>
      {open && url && (
        <div role="dialog" aria-label="الصورة" className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/85 p-4" onClick={() => setOpen(false)}>
          <img src={url} alt="صورة مرسلة" className="max-h-full max-w-full rounded-xl" />
          <button className="absolute end-4 top-4 rounded-full bg-surface/90 px-3 py-1 text-sm" onClick={() => setOpen(false)}>
            إغلاق
          </button>
        </div>
      )}
    </>
  );
}

const MAX_SECONDS = 120;

/** تسجيل رسالة صوتية: اضغط للبدء، ثم أرسل أو ألغِ. الحد دقيقتين */
export function VoiceRecorder({ onDone, onError, disabled }: { onDone: (blob: Blob, seconds: number) => void; onError: (msg: string) => void; disabled?: boolean }) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const keep = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanup = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    rec.current?.stream.getTracks().forEach((t) => t.stop());
    rec.current = null;
    setRecording(false);
    setSeconds(0);
  };

  useEffect(() => () => {
    keep.current = false;
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
    cleanup();
  }, []);

  const start = async () => {
    const mime = recorderMime();
    if (mime === null || !navigator.mediaDevices?.getUserMedia) return onError("المتصفح هذا ما يدعم التسجيل");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return onError("اسمح للمتصفح يستخدم المايك عشان تسجّل");
    }
    const r = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    chunks.current = [];
    keep.current = false;
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => {
      const secs = (Date.now() - started.current) / 1000;
      const type = (r.mimeType || mime || "audio/webm").split(";")[0];
      const blob = new Blob(chunks.current, { type });
      const send = keep.current && secs >= 0.8 && blob.size > 0;
      cleanup();
      if (send) onDone(blob, Math.round(secs));
    };
    rec.current = r;
    started.current = Date.now();
    r.start(250);
    setRecording(true);
    timer.current = setInterval(() => {
      const secs = (Date.now() - started.current) / 1000;
      setSeconds(secs);
      if (secs >= MAX_SECONDS) stop(true);
    }, 250);
  };

  const stop = (send: boolean) => {
    keep.current = send;
    if (rec.current && rec.current.state !== "inactive") rec.current.stop();
    else cleanup();
  };

  if (!recording) {
    return (
      <button onClick={start} disabled={disabled} className="press rounded-full px-2.5 py-1 text-sm text-teal-700 hover:bg-teal-50 disabled:opacity-40" aria-label="تسجيل رسالة صوتية">
        <Icon name="mic" size={18} />
      </button>
    );
  }
  return (
    <div className="flex flex-1 items-center gap-2" aria-live="polite">
      <span className={cx("rec-dot h-2.5 w-2.5 rounded-full bg-over-600")} aria-hidden />
      <span className="text-xs text-ink-700 tabular-nums">{formatSeconds(seconds)}</span>
      <button onClick={() => stop(false)} className="ms-auto rounded-full px-2.5 py-1 text-xs text-ink-500 hover:bg-sand-100">
        إلغاء
      </button>
      <button onClick={() => stop(true)} className="press rounded-full bg-teal-700 px-3 py-1 text-xs text-white">
        إرسال التسجيل
      </button>
    </div>
  );
}
