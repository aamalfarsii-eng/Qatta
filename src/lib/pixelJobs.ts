// يرسل عمل البكسلات للعامل. إذا تعذّر العامل (متصفح قديم أو خطأ) يكمل في مكانه بنفس النتيجة
import type { PixelDone, PixelJob } from "./pixels";

let worker: Worker | null | undefined;
let next = 1;
const waiting = new Map<number, { ok: (d: PixelDone) => void; fail: () => void }>();

function start(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    const w = new Worker(new URL("./pixels.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<PixelDone>) => { waiting.get(e.data.id)?.ok(e.data); waiting.delete(e.data.id); };
    w.onerror = () => { worker = null; w.terminate(); for (const x of waiting.values()) x.fail(); waiting.clear(); };
    worker = w;
  } catch { worker = null; }
  return worker;
}

async function run(kind: PixelJob["kind"], image: ImageData): Promise<PixelDone> {
  const job: PixelJob = { id: next++, kind, buffer: image.data.buffer as ArrayBuffer, width: image.width, height: image.height };
  const w = start();
  if (w) {
    // نسخة للعامل، فتبقى الأصلية إذا احتجنا نكمل هنا
    const copy = job.buffer.slice(0);
    const done = await new Promise<PixelDone | null>((resolve) => {
      waiting.set(job.id, { ok: resolve, fail: () => resolve(null) });
      w.postMessage({ ...job, buffer: copy }, [copy]);
    });
    if (done) return done;
  }
  return (await import("./pixels")).runPixels(job);
}

export async function withoutLines(image: ImageData): Promise<ImageData> {
  const { buffer } = await run("lines", image);
  return new ImageData(new Uint8ClampedArray(buffer!), image.width, image.height);
}
export const qrText = async (image: ImageData): Promise<string | null> => (await run("qr", image)).text ?? null;
