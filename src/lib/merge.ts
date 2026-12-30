// دمج ثلاثي لحدث عُدّل على جهازين: الأساس (آخر نسخة متزامنة) ونسختي ونسخة الخادم.
// يُستخدم عند إرسال تعديلات حُفظت دون اتصال، حتى لا يمسح الإرسال المتأخر ما أضافه غيري في الأثناء.
// القاعدة لكل عنصر (بند، مشارك، تصنيف، تحويل، مهمة) بمعرّفه:
// - تغيّر عندي فقط ← نسختي. تغيّر عندهم فقط ← نسختهم.
// - تغيّر عند الطرفين ← البنود تُدمج حقلًا حقلًا (mergeItem)، وغيرها الأحدث حسب updatedAt (وإلا نسختي) ويُسجَّل تعارضًا للمراجعة.
// - حذفته أنا ولم يتغير عندهم ← يُحذف. حذفته وعدّلوه هم ← يبقى تعديلهم (لا نفقد بيانات).
// - عدّلته أنا وحذفوه هم ← يعود بتعديلي.
import type { EventBundle, Settlement } from "../types/budget.ts";

type Entity = { id: string; updatedAt?: string | null };
export interface MergeConflict { kind: string; id: string; title: string }

/**
 * مقارنة بالمحتوى لا بالشكل: ترتيب المفاتيح لا يهم، وnull كغياب الحقل، والتواريخ بقيمتها لا بصيغتها،
 * وقوائم النصوص (مثل المستبعدين) بلا ترتيب. ونتجاهل updatedAt/createdAt لأن الخادم يضبطها بنفسه عند كل حفظ.
 */
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
function canon(v: unknown): unknown {
  if (Array.isArray(v)) {
    const xs = v.map(canon);
    return xs.every((x) => typeof x === "string") ? [...(xs as string[])].sort() : xs;
  }
  if (typeof v === "string" && STAMP.test(v)) { const t = Date.parse(v); return Number.isNaN(t) ? v : t; }
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) {
      if (k === "updatedAt" || k === "createdAt") continue;
      const x = (v as Record<string, unknown>)[k];
      if (k === "recurring" && x === false) continue; // الخادم يرجع غير المتكرر بلا الحقل
      if (x !== null && x !== undefined) out[k] = canon(x);
    }
    return out;
  }
  return v;
}
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const when = (v: unknown) => { const t = Date.parse(String(v ?? "")); return Number.isNaN(t) ? 0 : t; };
const label = (x: Record<string, unknown>) => String(x.title ?? x.displayName ?? x.name ?? x.id ?? "");

/**
 * حقول البند الوصفية مستقلة: اسم غيّرته أنا ومبلغ غيّره غيري يجتمعان. أما المبالغ والحالة والدافع والتقسيم
 * فكتلة واحدة تؤخذ من نسخة واحدة، لأن خلطها من نسختين يعطي قسمة لم يكتبها أحد.
 */
export const ITEM_TEXT_FIELDS = ["title", "vendor", "categoryKey", "phaseId", "dueDate", "notes"] as const;
function mergeItem(b: Record<string, unknown>, m: Record<string, unknown>, s: Record<string, unknown>): { pick: Record<string, unknown>; conflict: boolean } {
  const newer = when(s.updatedAt) > when(m.updatedAt) ? s : m;
  let conflict = false;
  const side = (get: (x: Record<string, unknown>) => unknown) => {
    const mc = !same(get(b), get(m)), sc = !same(get(b), get(s));
    if (mc && sc && !same(get(m), get(s))) { conflict = true; return newer; }
    return mc ? m : s;
  };
  const text = new Set<string>(ITEM_TEXT_FIELDS);
  const pick = { ...side((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !text.has(k)))) };
  for (const k of ITEM_TEXT_FIELDS) {
    const from = side((x) => x[k]);
    if (k in from) pick[k] = from[k]; else delete pick[k];
  }
  pick.updatedAt = newer.updatedAt;
  return { pick, conflict };
}

export function mergeList<T extends Entity>(base: T[], mine: T[], theirs: T[], kind: string, conflicts: MergeConflict[]): T[] {
  const B = new Map(base.map((x) => [x.id, x]));
  const M = new Map(mine.map((x) => [x.id, x]));
  const S = new Map(theirs.map((x) => [x.id, x]));
  const out = new Map<string, T>();
  // ترتيب ثابت: ترتيب الخادم ثم الجديد عندي
  const ids = [...new Set([...theirs.map((x) => x.id), ...mine.map((x) => x.id), ...base.map((x) => x.id)])];
  for (const id of ids) {
    const b = B.get(id), m = M.get(id), s = S.get(id);
    const mineChanged = !same(b, m);
    const theirsChanged = !same(b, s);
    let pick: T | undefined;
    if (!mineChanged) pick = s;
    else if (!theirsChanged) pick = m;
    else if (!m) pick = s; // حذفته أنا وعدّلوه: نُبقي تعديلهم
    else if (!s) pick = m; // عدّلته وحذفوه: نُبقي تعديلي
    else if (same(m, s)) pick = m;
    else if (kind === "item" && b) {
      const r = mergeItem(b as never, m as never, s as never);
      pick = r.pick as unknown as T;
      if (r.conflict) conflicts.push({ kind, id, title: label(r.pick) });
    } else {
      pick = when(s.updatedAt) > when(m.updatedAt) ? s : m;
      conflicts.push({ kind, id, title: label(pick as unknown as Record<string, unknown>) });
    }
    if (pick) out.set(id, pick);
  }
  return [...out.values()];
}

/** دمج حقول الحدث نفسه حقلًا حقلًا بنفس القاعدة */
function mergeFields<T extends object>(base: T, mine: T, theirs: T, kind: string, conflicts: MergeConflict[]): T {
  const out: Record<string, unknown> = { ...(theirs as Record<string, unknown>) };
  const b = base as Record<string, unknown>, m = mine as Record<string, unknown>, s = theirs as Record<string, unknown>;
  for (const k of new Set([...Object.keys(b), ...Object.keys(m), ...Object.keys(s)])) {
    if (k === "updatedAt") continue;
    const mc = !same(b[k], m[k]), sc = !same(b[k], s[k]);
    if (mc && !sc) out[k] = m[k];
    else if (mc && sc && !same(m[k], s[k])) {
      const mineNewer = when(m.updatedAt) >= when(s.updatedAt);
      out[k] = mineNewer ? m[k] : s[k];
      conflicts.push({ kind, id: k, title: k });
    }
  }
  out.updatedAt = [m.updatedAt, s.updatedAt].map((x) => String(x ?? "")).sort().at(-1);
  return out as T;
}

/** نفس التحويل سجّله الطرفان: نفس الشخصين والمبلغ والشهر */
export const sameTransfer = (a: Settlement, b: Settlement) =>
  a.id !== b.id && a.fromParticipantId === b.fromParticipantId && a.toParticipantId === b.toParticipantId &&
  Math.abs(a.amount - b.amount) < 0.005 && (a.monthKey ?? null) === (b.monthKey ?? null);

/** المحوّل والمستلم يضغطان «تم التحويل» كلٌّ من جواله: يُحسب مرة واحدة، وتبقى نسخة الخادم ومعها ما أضفته أنا من إثبات أو ملاحظة */
function mergeSettlements(base: Settlement[], mine: Settlement[], theirs: Settlement[], conflicts: MergeConflict[]): Settlement[] {
  const known = new Set(base.map((x) => x.id));
  const server = new Set(theirs.map((x) => x.id));
  const twins = new Map<string, Settlement>();
  const rest = mine.filter((m) => {
    if (known.has(m.id) || server.has(m.id)) return true;
    const twin = theirs.find((s) => !known.has(s.id) && !twins.has(s.id) && sameTransfer(m, s) && !mine.some((x) => x.id === s.id));
    if (twin) twins.set(twin.id, m);
    return !twin;
  });
  return mergeList(base, rest, theirs, "settlement", conflicts).map((s) => {
    const m = twins.get(s.id);
    return m ? { ...s, note: s.note ?? m.note, proofPath: s.proofPath ?? m.proofPath } : s;
  });
}

export function mergeBundles(base: EventBundle, mine: EventBundle, theirs: EventBundle): { bundle: EventBundle; conflicts: MergeConflict[] } {
  const conflicts: MergeConflict[] = [];
  const bundle: EventBundle = {
    ...theirs,
    event: mergeFields(base.event, mine.event, theirs.event, "event", conflicts),
    participants: mergeList(base.participants, mine.participants, theirs.participants, "participant", conflicts),
    categories: mergeList(base.categories, mine.categories, theirs.categories, "category", conflicts),
    items: mergeList(base.items, mine.items, theirs.items, "item", conflicts),
    settlements: mergeSettlements(base.settlements, mine.settlements, theirs.settlements, conflicts),
  };
  // المشروع القائم: يبقى مفعّلًا ما دام فيه دخل، وإلا يؤخذ قرار من غيّر التفعيل
  const income = mergeList(base.income ?? [], mine.income ?? [], theirs.income ?? [], "item", conflicts);
  const running = !!base.income !== !!mine.income ? !!mine.income : !!theirs.income;
  const since = !!base.income !== !!mine.income ? mine.incomeSince : theirs.incomeSince ?? mine.incomeSince;
  delete bundle.incomeSince;
  if (running || income.length) {
    bundle.income = income;
    if (since) bundle.incomeSince = since;
  } else delete bundle.income;
  if (base.tasks || mine.tasks || theirs.tasks) bundle.tasks = mergeList(base.tasks ?? [], mine.tasks ?? [], theirs.tasks ?? [], "task", conflicts);
  // بند يشير لمشارك حُذف عند الطرف الآخر: نُبقي المشارك حتى لا تختل الحسابات
  const ids = new Set(bundle.participants.map((p) => p.id));
  const missing = new Set<string>();
  for (const i of [...bundle.items, ...(bundle.income ?? [])]) for (const pid of [i.paidByParticipantId, ...(i.payers ?? []).map((p) => p.participantId)]) if (pid && !ids.has(pid)) missing.add(pid);
  for (const s of bundle.settlements) for (const pid of [s.fromParticipantId, s.toParticipantId]) if (!ids.has(pid)) missing.add(pid);
  for (const pid of missing) {
    const back = mine.participants.find((p) => p.id === pid) ?? theirs.participants.find((p) => p.id === pid) ?? base.participants.find((p) => p.id === pid);
    if (back) bundle.participants.push(back);
  }
  return { bundle, conflicts };
}

/** هل تغيّرت نسخة الخادم عن الأساس؟ (بالمحتوى، مع تجاهل الحقول المحسوبة للعرض) */
export function bundleChanged(base: EventBundle, theirs: EventBundle): boolean {
  const pick = (b: EventBundle) => ({ event: b.event, participants: b.participants, categories: b.categories, items: b.items, settlements: b.settlements, income: b.income ?? null, incomeSince: b.incomeSince ?? null, tasks: b.tasks ?? [] });
  return !same(pick(base), pick(theirs));
}

/** أعمدة صف البند التي تغيّرت فقط، حتى لا يكتب الحفظ فوق حقل عدّله جهاز آخر في اللحظة نفسها. المبالغ كتلة واحدة كما في الدمج */
const TEXT_COLUMNS = ["title", "vendor", "category_key", "project_phase_id", "due_date", "notes"];
export function rowPatch(prev: Record<string, unknown>, next: Record<string, unknown>): Record<string, unknown> {
  const keys = Object.keys(next).filter((k) => k !== "id" && k !== "event_id");
  const rest = keys.filter((k) => !TEXT_COLUMNS.includes(k));
  const send = keys.filter((k) => TEXT_COLUMNS.includes(k) && !same(prev[k], next[k]));
  if (rest.some((k) => !same(prev[k], next[k]))) send.push(...rest);
  return Object.fromEntries(send.map((k) => [k, next[k]]));
}

type Part = { id: string };
/**
 * ما يكتبه الحفظ وما يحذفه. الكتابة لما اختلف عن نسخة الخادم المقروءة (base)، والحذف لما كان معروفًا (known) وأُزيل.
 * عنصر لم نقرأه أبدًا (أضافه جهاز آخر في نفس اللحظة) لا يدخل في الحذف. بدون base يُكتب كل شيء.
 */
export function saveDiff(next: EventBundle, base: EventBundle | null, known: EventBundle | null) {
  const part = <T extends Part>(xs: T[], from: T[] | undefined, old: T[] | undefined) => {
    const prev = new Map((from ?? []).map((x) => [x.id, x]));
    const keep = new Set(xs.map((x) => x.id));
    return { write: xs.filter((x) => !prev.has(x.id) || !same(prev.get(x.id), x)), remove: (old ?? []).map((x) => x.id).filter((id) => !keep.has(id)) };
  };
  return {
    participants: part(next.participants, base?.participants, known?.participants),
    categories: part(next.categories, base?.categories, known?.categories),
    items: part(next.items, base?.items, known?.items),
    settlements: part(next.settlements, base?.settlements, known?.settlements),
  };
}
