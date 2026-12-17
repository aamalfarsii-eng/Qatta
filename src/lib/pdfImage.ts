// أول صفحة من PDF كصورة (لمستندات الحجز وغيرها)، بنفس مكتبة pdf.js الموجودة مع قارئ الفواتير.
const base = "/bill-reader/";

export async function pdfFirstPage(file: Blob, maxSide = 1600): Promise<File> {
  const url = base + "pdf.min.mjs";
  const pdf: typeof import("pdfjs-dist/legacy/build/pdf.mjs") = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
  pdf.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs";
  const task = pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
  task.onPassword = () => {
    void task.destroy();
  };
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const v1 = page.getViewport({ scale: 1 });
    const scale = Math.min(3, maxSide / Math.max(v1.width, v1.height));
    const view = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(view.width);
    canvas.height = Math.round(view.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: view, canvas }).promise;
    const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("تعذّر تحويل الملف"))), "image/jpeg", 0.85));
    return new File([blob], "booking.jpg", { type: "image/jpeg" });
  } catch {
    throw new Error("تعذّر فتح ملف PDF. جرّب صورة أو لقطة شاشة للحجز.");
  } finally {
    void task.destroy();
  }
}
