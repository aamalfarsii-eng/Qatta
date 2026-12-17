// نوافذ التأكيد والتنبيه بتصميم التطبيق بدل confirm/alert/prompt الأصلية.
// تُرجع Promise، ويعرضها DialogHost المركّب مرة واحدة في الصفحة.

export type DialogRequest =
  | { kind: "confirm"; message: string; ok: string; cancel: string; danger: boolean; resolve: (v: boolean) => void }
  | { kind: "alert"; message: string; ok: string; resolve: () => void }
  | { kind: "prompt"; message: string; ok: string; cancel: string; value: string; resolve: (v: string | null) => void };

type Listener = (req: DialogRequest) => void;
let listener: Listener | null = null;
const queue: DialogRequest[] = [];

/** يُستدعى من DialogHost فقط */
export function connectDialogs(l: Listener | null): void {
  listener = l;
  if (l) while (queue.length) l(queue.shift()!);
}

function open(req: DialogRequest): void {
  if (listener) listener(req);
  else queue.push(req);
}

const DANGER = /حذف|إلغاء الرابط|نهائي|إخراج|فك الربط|استبدال/;

/** سؤال نعم/لا. الأزرار الخطرة (الحذف…) تظهر بالأحمر تلقائيًا */
export function ask(message: string, opts: { ok?: string; cancel?: string; danger?: boolean } = {}): Promise<boolean> {
  const danger = opts.danger ?? DANGER.test(message);
  const ok = opts.ok ?? (danger && /^\s*حذف/.test(message) ? "حذف" : "متابعة");
  return new Promise((resolve) => open({ kind: "confirm", message, ok, cancel: opts.cancel ?? "إلغاء", danger, resolve }));
}

export function tell(message: string, ok = "حسنًا"): Promise<void> {
  return new Promise((resolve) => open({ kind: "alert", message, ok, resolve }));
}

export function askText(message: string, value = "", opts: { ok?: string; cancel?: string } = {}): Promise<string | null> {
  return new Promise((resolve) => open({ kind: "prompt", message, ok: opts.ok ?? "حفظ", cancel: opts.cancel ?? "إلغاء", value, resolve }));
}
