/** تواريخ جاهزة للإدخال بضغطة: بالتوقيت المحلي، بصيغة YYYY-MM-DD */
const pad = (n: number) => String(n).padStart(2, "0");
export const isoLocal = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return isoLocal(new Date(y, m - 1, d + n));
}

/** الخميس الجاي (بداية الويكند في السعودية)؛ إذا اليوم خميس فالذي بعده */
export function nextThursday(today: string): string {
  const [y, m, d] = today.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  const ahead = (4 - dow + 7) % 7 || 7;
  return addDays(today, ahead);
}

export function firstOfNextMonth(today: string): string {
  const [y, m] = today.split("-").map(Number);
  return isoLocal(new Date(y, m, 1));
}

export type QuickDate = { label: string; value: string };

export function quickDates(mode: "past" | "future", today: string): QuickDate[] {
  return mode === "past"
    ? [
        { label: "اليوم", value: today },
        { label: "أمس", value: addDays(today, -1) },
        { label: "قبل يومين", value: addDays(today, -2) },
      ]
    : [
        { label: "اليوم", value: today },
        { label: "بكرة", value: addDays(today, 1) },
        { label: "الخميس الجاي", value: nextThursday(today) },
        { label: "بعد أسبوع", value: addDays(today, 7) },
        { label: "أول الشهر الجاي", value: firstOfNextMonth(today) },
      ];
}
