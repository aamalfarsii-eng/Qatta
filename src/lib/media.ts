// أدوات المتصفح للصور والصوت في المحادثة

/** يصغّر الصورة لحد 1600 بكسل ويحوّلها JPEG، عشان ترتفع بسرعة وما تاكل المساحة */
export async function compressImage(file: File, max = 1600, quality = 0.82): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("ما قدرت أقرأ الصورة");
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("ما قدرت أجهّز الصورة");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", quality));
  if (!blob) throw new Error("ما قدرت أجهّز الصورة");
  return { blob, width, height };
}

/** أنسب صيغة تسجيل يدعمها المتصفح (آيفون يدعم mp4 بس) */
export function recorderMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return "";
}
