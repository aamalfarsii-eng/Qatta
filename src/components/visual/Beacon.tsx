import { useId } from "react";

const FLOORS = 6;
/** عرض البرج يضيق كلما ارتفع: من 27 عند القاعدة إلى 17 تحت الشرفة */
const half = (y: number) => 17 + ((y - 78) / (204 - 78)) * 10;

/**
 * منارة المشروع: ست طوابق تضيء من الأسفل بقدر الإنجاز الفعلي (الطابق الجاري يضيء بقدر ما اكتمل منه)،
 * والشعاع يقوى معها ويكتمل عند 100٪. الحركة في identity.css وتقف مع «تقليل الحركة».
 */
export function Beacon({ progress, className }: { progress: number; className?: string }) {
  const id = useId().replace(/[^\w-]/g, "");
  const u = (n: string) => `url(#${id}${n})`;
  const p = Math.max(0, Math.min(100, progress)) / 100;
  const lit = p * FLOORS;
  return (
    <svg aria-hidden viewBox="0 0 170 250" className={className} data-progress={Math.round(p * 100)}>
      <defs>
        <linearGradient id={`${id}wall`} x1="0" x2="1">
          <stop offset="0" stopColor="#0d0f15" />
          <stop offset="0.3" stopColor="#3a3029" />
          <stop offset="0.46" stopColor="#5d4a38" />
          <stop offset="0.72" stopColor="#241f1f" />
          <stop offset="1" stopColor="#0a0b10" />
        </linearGradient>
        <linearGradient id={`${id}copper`} x1="0" x2="1">
          <stop offset="0" stopColor="#5b3a18" />
          <stop offset="0.4" stopColor="#f4cc93" />
          <stop offset="0.62" stopColor="#d2934a" />
          <stop offset="1" stopColor="#4a2d11" />
        </linearGradient>
        <linearGradient id={`${id}dome`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f0c386" />
          <stop offset="0.5" stopColor="#a86f33" />
          <stop offset="1" stopColor="#3c240e" />
        </linearGradient>
        <linearGradient id={`${id}win`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff3d6" />
          <stop offset="1" stopColor="#f0a94f" />
        </linearGradient>
        <linearGradient id={`${id}rock`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b3a40" />
          <stop offset="1" stopColor="#0c0e13" />
        </linearGradient>
        <linearGradient id={`${id}rayL`} x1="1" x2="0">
          <stop offset="0" stopColor="#ffe2ac" stopOpacity="0.75" />
          <stop offset="1" stopColor="#ffcf86" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}rayR`} x1="0" x2="1">
          <stop offset="0" stopColor="#ffe2ac" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ffcf86" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${id}lamp`}>
          <stop offset="0" stopColor="#fffaf0" />
          <stop offset="0.3" stopColor="#ffdc9b" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffbe66" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}sea`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="rgb(var(--water))" stopOpacity="0.42" />
          <stop offset="1" stopColor="rgb(var(--water))" stopOpacity="0.04" />
        </linearGradient>
        {/* البحر يذوب عند الجانبين في ماء الرأس، فلا يظهر له حدّ */}
        <linearGradient id={`${id}fade`} x1="0" x2="1">
          <stop offset="0" stopColor="#000" />
          <stop offset="0.3" stopColor="#fff" />
          <stop offset="0.7" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </linearGradient>
        <mask id={`${id}shore`} maskUnits="userSpaceOnUse" x="0" y="215" width="170" height="40">
          <rect x="0" y="215" width="170" height="40" fill={u("fade")} />
        </mask>
      </defs>

      <g className="beacon-rays" style={{ opacity: 0.3 + p * 0.7 }}>
        <path d="M85 49 L-6 20 L-6 76 Z" fill={u("rayL")} />
        <path d="M85 49 L176 28 L176 68 Z" fill={u("rayR")} />
      </g>

      {/* الصخور خلف البرج ثم أمامه */}
      <path d="M26 226 L36 208 L52 201 L62 190 L84 186 L108 191 L121 202 L138 207 L148 226 Z" fill={u("rock")} />
      <path d="M62 190 L84 186 L108 191 L100 199 L72 199 Z" fill="#57524f" opacity="0.5" />

      {/* البرج */}
      <path d="M68 78 L102 78 L112 204 L58 204 Z" fill={u("wall")} />
      {Array.from({ length: FLOORS }, (_, i) => {
        const y = 204 - (i + 1) * 21;
        const x = half(y);
        const on = Math.max(0, Math.min(1, lit - i));
        return (
          <g key={i}>
            <path d={`M${85 - x} ${y} H${85 + x} L${85 + x + 0.3} ${y + 2.6} H${85 - x - 0.3} Z`} fill={u("copper")} opacity="0.85" />
            {[-8.5, 0, 8.5].map((d) => (
              <g key={d}>
                {on > 0 && <rect x={85 + d - 4.4} y={y + 5} width="8.8" height="14" rx="4.4" fill="#ffc873" opacity={on * 0.28} />}
                <path d={`M${85 + d - 2.3} ${y + 17} V${y + 9.4} a2.3 2.3 0 0 1 4.6 0 V${y + 17} Z`} fill="#0a0c11" stroke="#8a6233" strokeWidth="0.5" />
                {on > 0 && <path className="beacon-window" d={`M${85 + d - 2.3} ${y + 17} V${y + 9.4} a2.3 2.3 0 0 1 4.6 0 V${y + 17} Z`} fill={u("win")} opacity={0.25 + on * 0.75} />}
              </g>
            ))}
          </g>
        );
      })}
      {/* حافة ضوء على يمين البرج */}
      <path d="M100.6 80 L110 202" stroke="#e5a95c" strokeOpacity="0.35" strokeWidth="0.8" />
      <path d="M56 203 H114 L117 209 H53 Z" fill={u("copper")} opacity="0.7" />

      {/* الشرفة */}
      <path d="M66 78 L62 70 H108 L104 78 Z" fill="#1b181a" stroke="#8a6233" strokeWidth="0.6" />
      <rect x="59" y="67.5" width="52" height="3" rx="1.2" fill={u("copper")} />
      <g stroke="#c98f4b" strokeWidth="0.8">
        <path d="M61 61 H109" />
        {[62, 68, 74, 96, 102, 108].map((x) => <path key={x} d={`M${x} 61 V68`} />)}
      </g>

      {/* حجرة المصباح والقبة */}
      <rect x="74" y="42" width="22" height="26" rx="1.5" fill="#1a1512" />
      <rect x="75.5" y="43.5" width="19" height="23" fill="#ffdf9f" opacity={0.3 + p * 0.55} />
      <circle className="beacon-lamp" cx="85" cy="54" r="30" fill={u("lamp")} style={{ opacity: 0.45 + p * 0.55 }} />
      <g stroke="#3b2612" strokeWidth="1.2"><path d="M80.4 43 V67 M89.6 43 V67" /></g>
      <rect x="72" y="40" width="26" height="3.2" rx="1.2" fill={u("copper")} />
      <path d="M73 40 C74 27 80 22 85 20 C90 22 96 27 97 40 Z" fill={u("dome")} />
      <path d="M85 20 V9" stroke="#e5a95c" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="85" cy="19.5" r="2.1" fill="#f0c386" />

      {/* الباب */}
      <path d="M79.5 204 V193 a5.5 5.5 0 0 1 11 0 V204 Z" fill="#0a0c11" stroke="#c98f4b" strokeWidth="0.9" />

      <path d="M14 230 L24 216 L40 211 L52 217 L68 212 L86 218 L104 212 L122 218 L136 211 L150 218 L158 230 Z" fill={u("rock")} />
      <path d="M24 216 L40 211 L52 217 L40 220 Z M104 212 L122 218 L110 221 Z" fill="#6a625b" opacity="0.45" />

      <g mask={u("shore")}>
        <g className="beacon-sea">
          <path d="M-60 227 q15 -6 30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 V250 H-60 Z" fill={u("sea")} />
        </g>
        <g className="beacon-sea is-slow">
          <path d="M-60 234 q15 -5 30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 t30 0 V250 H-60 Z" fill={u("sea")} />
        </g>
      </g>
    </svg>
  );
}
