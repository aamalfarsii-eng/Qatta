"use client";

// أدوات الحدث الثانوية تُحمَّل عند الحاجة بدل ما تثقل أول فتح للتطبيق،
// وتُجهَّز بهدوء بعد ما يرتاح المتصفح عشان تفتح فوراً لما تضغطها.

import dynamic from "next/dynamic";

const loaders = {
  SmartImport: () => import("../import/SmartImport").then((m) => m.SmartImport),
  ReceiptImport: () => import("../import/ReceiptImport").then((m) => m.ReceiptImport),
  SmartPlanner: () => import("../planner/SmartPlanner").then((m) => m.SmartPlanner),
  TravelAssistant: () => import("../planner/TravelAssistant").then((m) => m.TravelAssistant),
  SharePanel: () => import("../share/SharePanel").then((m) => m.SharePanel),
  EventSettings: () => import("./EventSettings").then((m) => m.EventSettings),
  EventTalk: () => import("../talk/EventTalk").then((m) => m.EventTalk),
  ChatThread: () => import("../talk/ChatThread").then((m) => m.ChatThread),
};

function Loading() {
  return <div aria-hidden className="h-24 animate-pulse rounded-[22px] bg-ink-900/5" />;
}

export const SmartImport = dynamic(loaders.SmartImport, { ssr: false, loading: Loading });
export const ReceiptImport = dynamic(loaders.ReceiptImport, { ssr: false, loading: Loading });
export const SmartPlanner = dynamic(loaders.SmartPlanner, { ssr: false, loading: Loading });
export const TravelAssistant = dynamic(loaders.TravelAssistant, { ssr: false, loading: Loading });
export const SharePanel = dynamic(loaders.SharePanel, { ssr: false, loading: Loading });
export const EventSettings = dynamic(loaders.EventSettings, { ssr: false, loading: Loading });
export const EventTalk = dynamic(loaders.EventTalk, { ssr: false, loading: Loading });
export const ChatThread = dynamic(loaders.ChatThread, { ssr: false, loading: Loading });

let prefetched = false;
/** تجهيز الأدوات في وقت فراغ المتصفح (مرة وحدة) */
export function prefetchEventTools(): void {
  if (prefetched || typeof window === "undefined" || (navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData) return;
  prefetched = true;
  const run = () => [loaders.EventSettings,loaders.SharePanel].forEach((load) => void load().catch(() => {}));
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 1500);
}

