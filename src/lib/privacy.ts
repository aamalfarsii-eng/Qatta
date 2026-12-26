// حماية الخصوصية في الروابط العامة: لا رقم جوال ولا بصمته ولا جزء منه

import type { EventBundle } from "../types/budget.ts";

/** نسخة عامة من الحدث بدون أرقام الجوالات */
export async function toPublicBundle(bundle: EventBundle): Promise<EventBundle> {
  return { ...bundle, participants: bundle.participants.map((p) => ({ ...p, phoneNormalized: null })) };
}
