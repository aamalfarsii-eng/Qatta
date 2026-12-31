import { getLang } from "./i18n.ts";

const at = (iso: string) => new Date(iso.slice(0, 10) + "T00:00:00Z");
const show = (iso: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(getLang() === "en" ? "en-GB" : "ar-SA-u-ca-gregory-nu-latn", { ...o, timeZone: "UTC" }).format(at(iso));
const DAY = { day: "numeric" } as const;
const SHORT = { day: "numeric", month: "long" } as const;

/** اليوم والشهر فقط: «12 يناير»، والسنة تُكتب إن لم تكن سنة اليوم */
export const shortDate = (iso: string, today: string) => show(iso, iso.slice(0, 4) === today.slice(0, 4) || Math.abs(+at(iso) - +at(today)) < 183 * 864e5 ? SHORT : { ...SHORT, year: "numeric" });

/** موعد الحدث مختصرًا: «12 – 18 يناير»، أو «28 يناير – 3 فبراير»، أو يوم واحد */
export function dateRange(start: string | null, end: string | null, today: string): string | null {
  const a = start ?? end;
  if (!a) return null;
  if (!end || !start || end === start) return shortDate(a, today);
  if (start.slice(0, 7) === end.slice(0, 7)) return `${show(start, DAY)} – ${shortDate(end, today)}`;
  return `${shortDate(start, today)} – ${shortDate(end, today)}`;
}
