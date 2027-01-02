"use client";
import { useEffect, useState } from "react";
import { BUDDY_EVENT, type BuddyKind } from "@/lib/companion";
import { CompanionFace, useCompanionPrefs } from "./Companion";
import { reducedMotion } from "../motion";

/** فقاعة صغيرة للرفيق تطلع ثلاث ثواني عند حدث مهم، وتختفي. ما تطلع لو الرفيق مخفي */
export function BuddyToast() {
  const [prefs] = useCompanionPrefs();
  const [say, setSay] = useState<{ kind: BuddyKind; text: string; at: number } | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ kind: BuddyKind; text: string }>).detail;
      if (d?.text) setSay({ ...d, at: Date.now() });
    };
    window.addEventListener(BUDDY_EVENT, on);
    return () => window.removeEventListener(BUDDY_EVENT, on);
  }, []);
  useEffect(() => {
    if (!say) return;
    const t = setTimeout(() => setSay(null), say.kind === "over" ? 5000 : 3200);
    return () => clearTimeout(t);
  }, [say]);
  if (!say || prefs.hidden) return null;
  const mood = say.kind === "over" ? "nudge" : "success";
  return (
    <div role="status" className="buddy-toast" data-kind={say.kind} key={say.at}>
      <CompanionFace mood={mood} still={prefs.still || reducedMotion()} size={34} />
      <p>{say.text}</p>
    </div>
  );
}
