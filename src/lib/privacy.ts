// حماية الخصوصية في الروابط العامة: إخفاء أرقام الجوالات واستبدالها ببصمة SHA-256

import type { EventBundle } from "../types/budget.ts";
import { maskPhone } from "./phone.ts";

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** نسخة عامة من الحدث بدون أرقام جوالات صريحة */
export async function toPublicBundle(bundle: EventBundle): Promise<EventBundle> {
  const participants = await Promise.all(
    bundle.participants.map(async (p) => ({
      ...p,
      phoneNormalized: null,
      phoneHash: p.phoneNormalized ? await sha256Hex(p.phoneNormalized) : p.phoneHash ?? null,
      phoneMasked: p.phoneNormalized ? maskPhone(p.phoneNormalized) : p.phoneMasked ?? null,
    })),
  );
  return { ...bundle, participants };
}
