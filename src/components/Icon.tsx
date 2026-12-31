// أيقونات خطية رفيعة بنفس أسلوب AllinLingo: شبكة 24، خط 1.8، أطراف دائرية، لون النص الحالي.
// Glyph يحوّل الإيموجي القديم لأيقونة لو لها مقابل، وإلا يعرضه كما هو.

import type { ReactNode } from "react";

const P: Record<string, string> = {
  gear: '<circle cx="12" cy="12" r="3"/><path d="M10 2h4l.6 2.6 2 .9 2.3-1.3 2.9 3-1.3 2.2.8 2 2 .6v2l-2.6.6-.9 2 1.3 2.3-2.9 2.9-2.3-1.3-2 .8L14 23h-4l-.6-2.5-2-.9-2.3 1.3-2.9-2.9 1.3-2.3-.8-2L1 13v-3l2.5-.6.9-2-1.3-2.3L6 2.2l2.3 1.3L10 3Z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  receipt: '<path d="M5 3h14v18l-2.5-1.6L14 21l-2-1.6L10 21l-2.5-1.6L5 21z"/><path d="M8.5 8h7M8.5 11.5h7M8.5 15h4"/>',
  chat: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-5 4.5V16a2.5 2.5 0 0 1-1-2z"/><path d="M8.5 9.5h7M8.5 12.5h4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  swap: '<path d="m17 2.5 3 3-3 3"/><path d="M4 11.5v-2a4 4 0 0 1 4-4h12"/><path d="m7 21.5-3-3 3-3"/><path d="M20 12.5v2a4 4 0 0 1-4 4H4"/>',
  spark: '<path d="M12 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5z"/><path d="M19 16v4M17 18h4" opacity=".6"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  archive: '<rect x="3" y="4" width="18" height="4.5" rx="1.2"/><path d="M5 8.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V8.5"/><path d="M10 12.5h4"/>',
  pen: '<path d="M4 20h4L19.5 8.5a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  palette: '<path d="M12 3a9 9 0 0 0 0 18c1.4 0 2-1 1.6-2.2-.5-1.4.4-2.8 1.9-2.8H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1.1" fill="currentColor"/><circle cx="10.5" cy="7" r="1.1" fill="currentColor"/><circle cx="15.5" cy="8" r="1.1" fill="currentColor"/>',
  key: '<circle cx="8" cy="15" r="4.5"/><path d="m11.2 11.8 8.3-8.3M16.5 6.5l2.5 2.5M14.5 8.5l2 2"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1.1 1.3 1.1 2.2h5c0-.9.5-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2.5"/>',
  pin: '<path d="M12 21.5s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9.5" r="2.5"/>',
  camera: '<path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h2L9 3.5h6L16.5 6h2A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><circle cx="12" cy="12.5" r="3.8"/>',
  qr: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.5"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.5"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.5"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM14 18.5v2M18.5 14h2"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  file: '<path d="M6.5 3H14l5 5v11.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3z"/><path d="M14 3v5h5M8.5 13h7M8.5 16.5h5"/>',
  upload: '<path d="M12 15.5V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15v3.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V15"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h2M14 14h2M8 17.5h2" opacity=".6"/>',
  plane: '<path d="M10.5 13.5 3 11l1.5-1.5 7.5 1L16.5 6c1-1 2.6-1.4 3.3-.7.7.7.3 2.3-.7 3.3L14.5 13l1 7.5L14 22l-2.5-7.5L8 18v2.5L6.5 22l-1-3.5L2 17.5 3.5 16H6z"/>',
  bed: '<path d="M3 19V6M3 14.5h18V19M21 14.5V12a3 3 0 0 0-3-3h-7v5.5"/><circle cx="7" cy="11" r="1.8"/>',
  ticket: '<path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h15A1.5 1.5 0 0 1 21 7.5v2.5a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5V14a2 2 0 0 0 0-4z"/><path d="M14.5 6v12" stroke-dasharray="2 2.2"/>',
  food: '<path d="M6 3v7a2 2 0 0 0 2 2v9M10 3v7a2 2 0 0 1-2 2M8 3v5"/><path d="M17.5 21V3c-2 1.2-3 4-3 7.5V13h3"/>',
  gift: '<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M12 8v13"/><path d="M12 8C10.5 4 7 4 7 6s3 2 5 2zM12 8c1.5-4 5-4 5-2s-3 2-5 2z"/>',
  luggage: '<rect x="5" y="6.5" width="14" height="13" rx="2.5"/><path d="M9 6.5V4.5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 4.5v2M9.5 10v6M14.5 10v6M8 19.5V21M16 19.5V21"/>',
  party: '<path d="M4 21 8.5 8.5l7 7z"/><path d="M13 3.5c.5 1.5 0 3-1.5 3.5M20.5 11c-1.5-.5-3 0-3.5 1.5M16 4.5l.5 2M19.5 7.5l-2 .5"/><circle cx="15" cy="9" r=".9" fill="currentColor"/>',
  cake: '<path d="M4 21h16M5 21v-6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6"/><path d="M5 16.5c1.2 1 2.5 1 3.5 0s2.3-1 3.5 0 2.3 1 3.5 0 2.3-1 3.5 0M12 13V9.5"/><path d="M12 4.5c.8 1 .8 2.2 0 3-.8-.8-.8-2 0-3z"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  barcode: '<path d="M3.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2M17 3.5h2A1.5 1.5 0 0 1 20.5 5v2M20.5 17v2a1.5 1.5 0 0 1-1.5 1.5h-2M7 20.5H5A1.5 1.5 0 0 1 3.5 19v-2M7.5 8v8M10.5 8v8M13 8v8M16.5 8v8"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  clipboard: '<rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 4.5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v.5a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zM8.5 11h7M8.5 14.5h7M8.5 18h4"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.7 2.7L16 9.5"/>',
  tick: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  checkSquare: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m8 12.3 2.7 2.7L16 9.5"/>',
  note: '<path d="M4 20h4L19.5 8.5a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13 20h7"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4a1.5 1.5 0 0 1 3 0v6.5M14 10.5V6a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7h-.5a6 6 0 0 1-4.6-2.2L3 15.6a1.6 1.6 0 0 1 2.4-2.1L8 16"/>',
  pause: '<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>',
  beacon: '<path d="M9 21l1.4-11h3.2L15 21"/><path d="M8.8 10h6.4M10 5h4v5h-4zM10 5l2-2.5L14 5M5.5 21h13M10 15.5h4"/>',
  crane: '<path d="M3 20.5h18M6 20.5V10h8v10.5M14 13.5h4v7M9 13h2M9 16.5h2M4 6.5h15M7.5 10V3.5L4 6.5M7.5 3.5 17 6.5V9"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  coins: '<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v4c0 1.7 2.7 3 6 3s6-1.3 6-3V7"/><path d="M9 14v3c0 1.7 2.7 3 6 3s6-1.3 6-3v-4c0-1.7-2.7-3-6-3"/>',
  wave: '<path d="M2.5 9c2.5-2 4.5-2 7 0s4.5 2 7 0 3.5-1.6 5-1"/><path d="M2.5 14c2.5-2 4.5-2 7 0s4.5 2 7 0 3.5-1.6 5-1"/><path d="M2.5 19c2.5-2 4.5-2 7 0s4.5 2 7 0 3.5-1.6 5-1" opacity=".5"/>',
  anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 10.5h8"/><path d="M4 13.5a8 8 0 0 0 16 0M4 13.5H2.5M20 13.5h1.5"/>',
  shell: '<path d="M12 20.5c-4.5 0-8.5-3.5-8.5-8.5A8.5 8.5 0 0 1 12 3.5 8.5 8.5 0 0 1 20.5 12c0 5-4 8.5-8.5 8.5z"/><path d="M12 20.5V9M12 20.5 6.5 10.5M12 20.5l5.5-10M12 20.5 4 14.5M12 20.5l8-6"/>',
  coral: '<path d="M12 21V12M12 15c-2.5-.5-4-2.5-4-5V7M12 12c2-.3 4-2 4-4.5V5M8 10c-1.8 0-3-1.3-3-3M16 9.5c1.6 0 3-1 3-3M10 21h4"/>',
  lifebuoy: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="m5.6 5.6 3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6"/>',
  sprout: '<path d="M12 21v-8"/><path d="M12 13C12 9 9.5 6.5 5 6.5c0 4 2.5 6.5 7 6.5zM12 11c0-3.5 2.2-6 6.5-6 0 3.8-2.4 6-6.5 6z"/>',
  jar: '<path d="M8 3h8M7.5 3v2.5L6 8v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8l-1.5-2.5V3"/><path d="M6 12h12"/>',
  alert: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r=".9" fill="currentColor"/>',
  chart: '<path d="M4 4v16h16"/><path d="M8 15v-3M12 15V8M16 15v-5"/>',
  steps: '<circle cx="5.5" cy="6" r="2"/><circle cx="5.5" cy="18" r="2"/><path d="M5.5 8v8M10.5 6h9M10.5 12h6M10.5 18h9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="6" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18" cy="12" r="1.3" fill="currentColor"/>',
  back: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  forward: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  trash: '<path d="M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2"/><path d="M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 11v5.5M14 11v5.5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
};

export type IconName = keyof typeof P;

// pathLength="1" يخلي كل خط طوله 1، فنقدر نرسمه بحركة stroke-dashoffset مهما كان طوله.
// نتجاهل الخطوط المتقطعة أصلاً حتى لا يتغير شكلها
const DRAWN: Record<string, string> = Object.fromEntries(
  Object.entries(P).map(([k, v]) => [
    k,
    v.replace(/<(path|circle|rect|ellipse)\b([^>]*)>/g, (m, tag: string, attrs: string) =>
      attrs.includes("stroke-dasharray") || attrs.includes('fill="currentColor"') ? m : `<${tag} pathLength="1"${attrs}>`,
    ),
  ]),
);

export const EMOJI_ICON: Record<string, IconName> = {
  "🏠": "home", "🧾": "receipt", "💬": "chat", "👥": "users", "👤": "user", "🔁": "swap", "✨": "spark",
  "🧭": "compass", "🔗": "link", "🗄️": "archive", "🗄": "archive", "✏️": "pen", "✎": "pen", "🎨": "palette",
  "🔑": "key", "💡": "bulb", "🛡️": "shield", "🔒": "lock", "📌": "pin", "📷": "camera", "🎤": "mic",
  "📄": "file", "⬆️": "upload", "📅": "calendar", "🗓️": "calendar", "✈️": "plane", "🏨": "bed",
  "🎟️": "ticket", "🍽️": "food", "🎁": "gift", "🧳": "luggage", "🎉": "party", "🎂": "cake", "▦": "grid",
  "👁": "eye", "📋": "clipboard", "✅": "check", "📝": "note", "✉": "mail", "✉️": "mail", "⏰": "clock",
  "✋": "hand", "⏸": "pause", "☑": "checkSquare", "🌙": "moon", "🪙": "coins", "🌊": "wave", "⚓": "anchor",
  "🐚": "shell", "🪸": "coral", "🛟": "lifebuoy", "🌱": "sprout", "🫙": "jar", "⚠️": "alert", "📊": "chart",
};

export function Icon({ name, size = 20, className, label }: { name: IconName; size?: number; className?: string; label?: string }) {
  return (
    <svg
      className={className ? `ico ${className}` : "ico"}
      data-icon={name}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      dangerouslySetInnerHTML={{ __html: DRAWN[name] ?? DRAWN.spark }}
    />
  );
}

/** يعرض أيقونة خطية بدل الإيموجي لو لها مقابل، وإلا الإيموجي كما هو */
export function Glyph({ e, size = 18, className }: { e: string; size?: number; className?: string }): ReactNode {
  const name = EMOJI_ICON[e] ?? EMOJI_ICON[e.replace(/️/g, "")];
  if (name) return <Icon name={name} size={size} className={className} />;
  return (
    <span aria-hidden className={className}>
      {e}
    </span>
  );
}

/** أيقونة داخل دائرة بحلقة ذهبية رفيعة، مثل بطاقات الأقسام في AllinLingo */
export function IconChip({ name, e, size = 20, className }: { name?: IconName; e?: string; size?: number; className?: string }) {
  return (
    <span aria-hidden className={className ? `ico-chip ${className}` : "ico-chip"}>
      {name ? <Icon name={name} size={size} /> : e ? <Glyph e={e} size={size} /> : null}
    </span>
  );
}
