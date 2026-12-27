"use client";

// عارض التقارير داخل التطبيق: محضر الملاحظات والتقرير الختامي والمستخلص والتقرير السنوي.
// يفتح فوق الصفحة بزر رجوع واضح، وزر الرجوع في الجوال يقفله بدل ما يطلع من التطبيق.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { connectReports } from "@/lib/tableExport";
import { pushBack } from "@/lib/backStack";
import { Icon } from "./Icon";
import { nativePrint } from "@/lib/native";

export function ReportHost() {
  const [html, setHtml] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const release = useRef<(() => void) | null>(null);

  useEffect(() => {
    connectReports((h) => setHtml(h));
    return () => connectReports(null);
  }, []);

  useEffect(() => {
    if (html === null) return;
    release.current = pushBack(() => {
      release.current = null;
      setHtml(null);
    });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", esc);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", esc);
    };
  }, [html]);

  const close = () => {
    const r = release.current;
    release.current = null;
    r?.();
    setHtml(null);
  };

  if (html === null || typeof document === "undefined") return null;
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1]?.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'") ?? "";

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title || "التقرير"} className="safe-top fixed inset-0 z-[220] flex flex-col bg-white">
      <div className="flex items-center gap-2 bg-teal-900 px-3 py-2.5 text-white">
        <button type="button" onClick={close} className="press inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white/12 px-3 font-bold">
          <Icon name="back" size={17} />
          رجوع
        </button>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold" translate="no">{title}</p>
        <button type="button" onClick={async () => { if (!(await nativePrint(html, title).catch(() => false))) frame.current?.contentWindow?.print(); }} className="press inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-bold text-teal-900">
          <Icon name="file" size={15} />
          طباعة أو PDF
        </button>
      </div>
      <iframe ref={frame} title={title || "التقرير"} srcDoc={html} className="min-h-0 w-full flex-1 border-0 bg-white" />
    </div>,
    document.body,
  );
}
