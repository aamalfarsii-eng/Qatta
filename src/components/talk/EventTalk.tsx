"use client";

import { useEffect, useState } from "react";
import type { EventBundle, Profile } from "@/types/budget";
import { canAnnounce, talkAvailable, type TalkFocus } from "@/lib/talk";
import { Card, EmptyState, Segmented } from "../ui";
import { ChatThread } from "./ChatThread";
import { SuggestionsPanel } from "./SuggestionsPanel";

/** تبويب «المحادثة»: كلام المشاركين والإعلان المثبت، والاقتراحات لصاحب الحدث */
export function EventTalk({ bundle, profile, cloud: cloudMode, focus }: { bundle: EventBundle; profile: Profile; cloud: boolean; focus?: (TalkFocus & { n: number }) | null }) {
  const [view, setView] = useState<"chat" | "ideas">(focus?.view === "ideas" ? "ideas" : "chat");
  // كل إشعار جديد يرجّع العرض المناسب حتى لو التبويب مفتوح
  useEffect(() => {
    if (focus) setView(focus.view === "ideas" ? "ideas" : "chat");
  }, [focus]);
  const isOwner = bundle.event.ownerId === profile.id;
  const [lead, setLead] = useState(isOwner);
  const cloud = cloudMode && talkAvailable();

  useEffect(() => {
    if (!cloud) return;
    canAnnounce(bundle.event.id).then(setLead).catch(() => setLead(isOwner));
  }, [bundle.event.id, cloud, isOwner]);

  if (!cloud) {
    return (
      <Card>
        <EmptyState icon="💬" title="المحادثة تحتاج حساب">
          سجّل دخولك برقم جوالك عشان تتكلم مع المشاركين وتوصلك تنبيهاتهم.
        </EmptyState>
      </Card>
    );
  }

  return (
    <Card className="space-y-4 p-4">
      <Segmented
        value={view}
        onChange={setView}
        className="w-full"
        options={[
          { value: "chat", label: "المحادثة" },
          { value: "ideas", label: lead ? "الاقتراحات الواصلة" : "اقتراح لصاحب الحدث" },
        ]}
      />
      {view === "chat" ? (
        <ChatThread key={focus?.n ?? 0} eventId={bundle.event.id} highlightAt={focus?.view === "chat" ? focus.at : undefined} profile={profile} participants={bundle.participants} canPin={lead} isOwner={isOwner} />
      ) : (
        <SuggestionsPanel eventId={bundle.event.id} profile={profile} canAnswer={lead} />
      )}
    </Card>
  );
}
