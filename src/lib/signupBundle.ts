import type { EventBundle, Profile } from "../types/budget.ts";
import type { DemoDb } from "./demo.ts";
import type { StorageAdapter } from "./storage.ts";

export function signupBundle(db: DemoDb, id: string, account: Profile, token: string): EventBundle | null {
  const b = db.bundles[id];
  const owner = db.currentProfileId;
  if (!owner || !b || b.event.id !== id || b.event.ownerId !== owner ||
      !b.participants.some(p => p.profileId === owner) ||
      b.participants.some(p => p.profileId && p.profileId !== owner)) return null;
  return {
    ...b,
    event: { ...b.event, ownerId: account.id, shareToken: token },
    participants: b.participants.map(p => p.profileId !== owner ? p : {
      ...p, profileId: account.id, displayName: account.displayName, phoneNormalized: account.phoneNormalized
    })
  };
}

const add = <T extends { id: string }>(have: T[], all: T[]) => {
  const ids = new Set(have.map(x => x.id));
  return [...have, ...all.filter(x => !ids.has(x.id))];
};

/**
 * نقل سابق انقطع في منتصفه: نكمل الناقص فقط، وما وصل للحساب (وقد يكون المستخدم عدّله) يبقى كما هو.
 * الاستثناءات تُكتب بعد البنود، فالبند الواصل بلا استثناءات يأخذها من الأصل حتى لا تتغير الحصص.
 */
export function completeBundle(existing: EventBundle, copy: EventBundle): EventBundle {
  const original = new Map(copy.items.map(i => [i.id, i]));
  return {
    ...existing,
    participants: add(existing.participants, copy.participants),
    categories: add(existing.categories, copy.categories),
    items: add(existing.items.map(i => i.excludedParticipantIds.length ? i : { ...i, excludedParticipantIds: original.get(i.id)?.excludedParticipantIds ?? [] }), copy.items),
    settlements: add(existing.settlements, copy.settlements),
    ...(existing.income || copy.income ? { income: add(existing.income ?? [], copy.income ?? []) } : {}),
    ...(existing.incomeSince || copy.incomeSince ? { incomeSince: existing.incomeSince ?? copy.incomeSince } : {})
  };
}

const missing = (saved: EventBundle | null, copy: EventBundle) => !saved || (["participants", "categories", "items", "settlements"] as const)
  .some(k => copy[k].some((x: { id: string }) => !saved[k].some((y: { id: string }) => y.id === x.id))) ||
  (!!copy.income && (!saved.income || copy.income.some(x => !saved.income!.some(y => y.id === x.id))));

/** ينقل الحدث ومهامه للحساب ويتأكد من وصولها. إعادة المحاولة بعد الانقطاع آمنة. false: المعرّف لحدث يملكه غيره */
export async function transferBundle(storage: Pick<StorageAdapter, "getBundle" | "saveBundle" | "saveTask">, copy: EventBundle): Promise<boolean> {
  const existing = await storage.getBundle(copy.event.id);
  if (existing && existing.event.ownerId !== copy.event.ownerId) return false;
  await storage.saveBundle(existing ? completeBundle(existing, copy) : copy);
  const saved = await storage.getBundle(copy.event.id);
  if (missing(saved, copy)) throw new Error("incomplete transfer");
  const done = new Set((existing?.tasks ?? []).map(t => t.id));
  for (const t of copy.tasks ?? []) if (!done.has(t.id)) await storage.saveTask(t, null);
  return true;
}
