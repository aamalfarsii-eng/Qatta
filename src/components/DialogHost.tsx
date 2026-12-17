"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { connectDialogs, type DialogRequest } from "@/lib/dialog";
import { Button, TextInput } from "./ui";

/** يعرض نوافذ ask/tell/askText واحدة تلو الأخرى، بتصميم التطبيق وباتجاه عربي */
export function DialogHost() {
  const [list, setList] = useState<DialogRequest[]>([]);
  const [text, setText] = useState("");
  const id = useId();
  const okRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cur = list[0];

  useEffect(() => {
    connectDialogs((req) => setList((l) => [...l, req]));
    return () => connectDialogs(null);
  }, []);

  useEffect(() => {
    if (!cur) return;
    if (cur.kind === "prompt") {
      setText(cur.value);
      setTimeout(() => inputRef.current?.select(), 30);
    } else setTimeout(() => okRef.current?.focus(), 30);
  }, [cur]);

  if (!cur || typeof document === "undefined") return null;

  const close = (answer: boolean) => {
    if (cur.kind === "confirm") cur.resolve(answer);
    else if (cur.kind === "alert") cur.resolve();
    else cur.resolve(answer ? text : null);
    setList((l) => l.slice(1));
  };

  return createPortal(
    <div
      className="veil fixed inset-0 z-[70] flex items-center justify-center bg-teal-950/40 px-4"
      onClick={() => close(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") close(false);
      }}
    >
      <form
        role={cur.kind === "alert" ? "dialog" : "alertdialog"}
        aria-modal="true"
        aria-describedby={id}
        dir="rtl"
        className="glass animate-sheet w-full max-w-sm rounded-[24px] !bg-surface/95 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          close(true);
        }}
      >
        <p id={id} className="whitespace-pre-line text-base leading-relaxed text-ink-900">
          {cur.message}
        </p>
        {cur.kind === "prompt" && (
          <TextInput ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} className="mt-3" aria-label={cur.message} />
        )}
        <div className="mt-5 flex gap-2">
          <Button ref={okRef} type="submit" className="min-h-11 flex-1" variant={cur.kind === "confirm" && cur.danger ? "danger" : "primary"}>
            {cur.ok}
          </Button>
          {cur.kind !== "alert" && (
            <Button type="button" variant="secondary" className="min-h-11 flex-1" onClick={() => close(false)}>
              {cur.cancel}
            </Button>
          )}
        </div>
      </form>
    </div>,
    document.body,
  );
}
