import type { EventBundle, Profile } from "../types/budget.ts";
import type { DemoDb } from "./demo.ts";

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
