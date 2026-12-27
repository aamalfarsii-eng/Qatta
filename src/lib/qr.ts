import qrcode from "qrcode-generator";

/** مصفوفة رمز QR (true = مربع غامق). مستوى تصحيح Q يتحمّل شعارًا صغيرًا في الوسط */
export function qrMatrix(text: string, level: "L" | "M" | "Q" | "H" = "Q"): boolean[][] | null {
  try {
    const q = qrcode(0, level);
    q.addData(text);
    q.make();
    const n = q.getModuleCount();
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
  } catch {
    return null; // النص أطول من سعة الرمز
  }
}

/** هل الخلية جزء من مربعات التحديد الثلاثة في الزوايا؟ (نرسمها بشكل خاص) */
export function inFinder(r: number, c: number, n: number): boolean {
  const box = (r0: number, c0: number) => r >= r0 && r < r0 + 7 && c >= c0 && c < c0 + 7;
  return box(0, 0) || box(0, n - 7) || box(n - 7, 0);
}
