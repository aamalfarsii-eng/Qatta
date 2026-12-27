// معالجة بكسلات الفاتورة: حسابات خالصة تعمل في عامل مستقل حتى لا تتجمد الشاشة، أو في مكانها إذا تعذّر العامل
import jsqr from "jsqr";

/** يمسح خطوط الجدول الطويلة (أفقية ورأسية) التي تربك قارئ النص */
export function eraseLines(data: Uint8ClampedArray, W: number, H: number) {
  const clean = (start: number, step: number, n: number, min: number) => {
    let run = 0;
    for (let j = 0; j <= n; j++) {
      const v = start + j * step;
      if (j < n && data[v] < 191) { run++; continue; }
      if (run >= min) for (let k = v - run * step; k < v; k += step) data[k] = data[k + 1] = data[k + 2] = 255;
      run = 0;
    }
  };
  for (let y = 0; y < H; y++) clean(y * W * 4, 4, W, W * 0.09);
  for (let x = 0; x < W; x++) clean(x * 4, 4 * W, H, W * 0.054);
}

export interface PixelJob { id: number; kind: "lines" | "qr"; buffer: ArrayBuffer; width: number; height: number }
export interface PixelDone { id: number; buffer?: ArrayBuffer; text?: string | null }

export function runPixels(job: PixelJob): PixelDone {
  const data = new Uint8ClampedArray(job.buffer);
  if (job.kind === "qr") return { id: job.id, text: jsqr(data, job.width, job.height, { inversionAttempts: "dontInvert" })?.data ?? null };
  eraseLines(data, job.width, job.height);
  return { id: job.id, buffer: job.buffer };
}
