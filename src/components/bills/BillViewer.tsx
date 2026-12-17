"use client";

import { useEffect, useRef, useState } from "react";

// عرض الفاتورة داخل التطبيق بدل فتحها برا: صورة أو PDF بعرض الشاشة، مع تكبير وزر رجوع.
// زر الرجوع في أندرويد يقفل العارض ويرجعك للفاتورة.
async function pdfPages(file: Blob): Promise<string[]> {
  const base = "/bill-reader/";
  const pdf: typeof import("pdfjs-dist/legacy/build/pdf.mjs") = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ base + "pdf.min.mjs");
  pdf.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs";
  const task = pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, maxImageSize: 16000000 });
  try {
    const doc = await task.promise;
    const urls: string[] = [];
    for (let i = 1; i <= Math.min(20, doc.numPages); i++) {
      const page = await doc.getPage(i);
      const v = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(3, 1600 / v.width) });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvas, viewport }).promise;
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.92));
      if (blob) urls.push(URL.createObjectURL(blob));
    }
    return urls;
  } finally {
    await task.destroy();
  }
}

export default function BillViewer({ file, title, onClose }: { file: Blob; title: string; onClose: () => void }) {
  const [pages, setPages] = useState<string[]>([]);
  const [failed, fail] = useState(false);
  const [zoom, setZoom] = useState(1);
  const closed = useRef(false);
  const done = useRef(onClose);
  done.current = onClose;

  useEffect(() => {
    let off = false;
    let made: string[] = [];
    (async () => {
      made = file.type === "application/pdf" ? await pdfPages(file) : [URL.createObjectURL(file)];
      if (off) made.forEach((u) => URL.revokeObjectURL(u));
      else setPages(made);
    })().catch(() => { if (!off) fail(true); });
    return () => { off = true; made.forEach((u) => URL.revokeObjectURL(u)); };
  }, [file]);

  // سجل خطوة في التاريخ عشان زر الرجوع يقفل العارض بدل ما يطلع من التطبيق
  useEffect(() => {
    history.pushState({ billViewer: true }, "");
    const pop = () => { if (!closed.current) { closed.current = true; done.current(); } };
    window.addEventListener("popstate", pop);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("popstate", pop);
      document.body.style.overflow = overflow;
      if (!closed.current && history.state?.billViewer) { closed.current = true; history.back(); }
    };
  }, []);

  const close = () => { if (history.state?.billViewer) history.back(); else if (!closed.current) { closed.current = true; done.current(); } };
  const step = (d: number) => setZoom((z) => Math.min(4, Math.max(1, Math.round((z + d) * 10) / 10)));

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="safe-top fixed inset-0 z-[200] flex flex-col" style={{ background: "#0d1b2a" }}>
      <div className="flex items-center gap-2 p-3 text-white">
        <button type="button" onClick={close} className="rounded-xl px-4 py-2 font-bold" style={{ background: "#ffffff22", color: "white" }}>رجوع</button>
        <span className="min-w-0 flex-1 truncate text-sm">{title}</span>
        <button type="button" aria-label="تصغير" disabled={zoom <= 1} onClick={() => step(-0.5)} className="h-10 w-10 rounded-xl text-xl" style={{ background: "#ffffff22", color: "white" }}>−</button>
        <button type="button" aria-label="تكبير" disabled={zoom >= 4} onClick={() => step(0.5)} className="h-10 w-10 rounded-xl text-xl" style={{ background: "#ffffff22", color: "white" }}>+</button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto" style={{ overscrollBehavior: "contain" }}>
        {failed ? (
          <p className="p-6 text-center text-white">ما قدرنا نعرض الملف. حمّله وافتحه من جهازك.</p>
        ) : !pages.length ? (
          <p className="p-6 text-center text-white">جارٍ فتح الفاتورة…</p>
        ) : (
          <div style={{ width: zoom * 100 + "%" }} className="mx-auto">
            {pages.map((u, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={u} src={u} alt={pages.length > 1 ? "صفحة " + (i + 1) : title} onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2.5))} className="mb-2 block w-full bg-white" style={{ maxWidth: "none" }} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
