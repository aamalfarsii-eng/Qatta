// أوامر التغيير: سجلات توثيق عنوانها يبدأ بـ «عمل إضافي». ربطها بالعقد وحالة موافقتها سطران داخل نص السجل
// («العقد المرتبط — …» و«حالة الموافقة — …»)، فلا تحتاج عمودًا جديدًا. المعتمد وحده يغيّر قيمة العقد.
import { vendorKey } from "./projectReport.ts";

export const CHANGE_PREFIX = "عمل إضافي";
export const CHANGE_STATES = ["بانتظار الموافقة", "معتمد", "مرفوض"] as const;
export type ChangeState = (typeof CHANGE_STATES)[number];

const LABELS = { contract: ["العقد المرتبط", "Related contract"], state: ["حالة الموافقة", "Approval status"] } as const;
type Field = keyof typeof LABELS;
const line = (f: Field) => new RegExp(`^(${LABELS[f].join("|")})[ \\t]*[—:][ \\t]*(.*)$`, "m");

export const readChange = (body: string, f: Field): string => body.match(line(f))?.[2].trim() ?? "";
export function writeChange(body: string, f: Field, value: string): string {
  const re = line(f);
  if (re.test(body)) return body.replace(re, (_, label: string) => `${label} — ${value}`);
  return (body.trimEnd() ? body.trimEnd() + "\n" : "") + `${LABELS[f][0]} — ${value}`;
}
export function changeState(body: string): ChangeState {
  const v = readChange(body, "state");
  return CHANGE_STATES.find((s) => s === v) ?? "بانتظار الموافقة";
}

interface Rec { id: string; title: string; kind: string; contractor?: string | null; amount: number | null; body: string }
export const isChange = (r: Pick<Rec, "kind" | "title">) => r.kind === "proof" && r.title.startsWith(CHANGE_PREFIX);

/** عقد أمر التغيير: المكتوب في السجل، وإلا عقد المقاول الوحيد. أكثر من احتمال = غير مرتبط */
export function contractOf<T extends Rec>(change: T, records: T[]): T | null {
  const mine = records.filter((r) => r.kind === "contract" && !!change.contractor?.trim() && vendorKey(r.contractor) === vendorKey(change.contractor));
  const named = readChange(change.body, "contract");
  const hits = named ? mine.filter((c) => c.title.trim() === named) : mine;
  return hits.length === 1 ? hits[0] : null;
}

export function changesOf<T extends Rec>(contract: T, records: T[]) {
  const own = records.filter((r) => isChange(r) && !!r.amount && contractOf(r, records)?.id === contract.id);
  return { approved: own.filter((r) => changeState(r.body) === "معتمد"), pending: own.filter((r) => changeState(r.body) === "بانتظار الموافقة") };
}

/** اعتماد أمر التغيير لمالك المشروع، ومثله تغيير مبلغ أو عقد أمر معتمد. ترجع true إذا كان الحفظ يحتاج المالك */
export function changeNeedsOwner(next: Omit<Rec, "id">, prev: Omit<Rec, "id"> | null): boolean {
  if (!isChange(next) || changeState(next.body) !== "معتمد") return false;
  if (!prev || !isChange(prev) || changeState(prev.body) !== "معتمد") return true;
  return next.amount !== prev.amount || vendorKey(next.contractor) !== vendorKey(prev.contractor) || readChange(next.body, "contract") !== readChange(prev.body, "contract");
}
