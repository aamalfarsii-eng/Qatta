import { STOREYS, storeys } from "@/lib/vista";
import { Metals, type Paint } from "./Metals";

/** شباك في البيت المشترك: حرف صاحبه، ومنوّر إذا ما عليه شي */
export interface Resident { name: string; clear: boolean }

const arch = (x: number, y: number, w: number, h: number) => `M${x - w / 2} ${y + h} V${y + w / 2} a${w / 2} ${w / 2} 0 0 1 ${w} 0 V${y + h} Z`;
const Base = ({ u, x = 20, w = 160 }: { u: Paint; x?: number; w?: number }) => (
  <>
    <rect x={x} y="206" width={w} height="3.4" rx="1.700" fill={u("copper")} />
    <rect x={x + 5} y="209.400" width={w - 10} height="3.600" rx="1.800" fill={u("floor")} />
  </>
);
const Plant = ({ x, u }: { x: number; u: Paint }) => (
  <g transform={`translate(${x} 206)`}>
    <g fill="#2f8f63"><path d="M0 -9 C-9 -13 -10 -21 -8 -25 C-3 -21 -1 -15 0 -9 Z" /><path d="M0 -9 C9 -13 10 -21 8 -25 C3 -21 1 -15 0 -9 Z" fill="#247450" /><path d="M0 -9 C-3 -17 -1 -26 0 -30 C2 -25 3 -16 0 -9 Z" fill="#3fae79" /></g>
    <path d="M-5.500 -10 H5.500 L4 0 H-4 Z" fill={u("copper")} />
  </g>
);

const firstLetter = (name: string) => [...name.trim().replace(/^ال(?=\S{2})/, "")][0]?.toUpperCase() ?? "";
/** توزيع الشبابيك على الأدوار، والأسفل أعرض */
const floors = (n: number) => {
  const rows = n <= 2 ? 1 : n <= 6 ? 2 : 3;
  return Array.from({ length: rows }, (_, r) => Math.floor((n + r) / rows));
};

/**
 * المصاريف المشتركة: بيت برواشين نحاسية، كل روشن لواحد من المشاركين وعليه حرفه.
 * ينوّر إذا صفّى نصيبه، ويبقى مطفيًا ما دام عليه تحويل.
 */
export function House({ people }: { people: Resident[] }) {
  const MAX = 12;
  const shown = people.length > MAX ? people.slice(0, MAX - 1) : people;
  const cells = people.length > MAX ? [...shown, { name: `+${people.length - shown.length}`, clear: people.slice(MAX - 1).every((p) => p.clear), more: true }] : shown;
  const rows = floors(Math.max(1, cells.length));
  const rowH = 112 / rows.length;
  const home = cells.length > 0 && cells.every((p) => p.clear);
  let at = 0;
  return (
    <svg viewBox="0 0 200 220">
      <Metals>
        {(u) => (
          <>
            <ellipse cx="98" cy="120" rx="104" ry="104" fill={u("halo")} opacity={home ? 0.8 : 0.45} />
            <path d="M160 44 L180 53 V206 H160 Z" fill={u("side")} />
            <path d="M160 44 L180 53" stroke="#c98f4b" strokeWidth="1.500" />
            <path d="M34 44 H160 V206 H34 Z" fill={u("wall")} />
            {[70, 106, 142].map((y) => <path key={y} d={arch(170, y, 7, 17)} fill={home ? u("win") : u("off")} stroke="#8a6233" strokeWidth="0.700" />)}
            {/* الشرفات العلوية */}
            <g fill={u("copper")}>
              {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${35.500 + i * 14} 40 v-4 h2.500 v-4 h2.500 l1.200 -5 l1.200 5 h2.500 v4 h2.500 v4 Z`} />)}
              <rect x="31" y="39.500" width="132" height="4.500" rx="1.500" />
            </g>
            {rows.map((count, r) => {
              const w = 122 / count, s = Math.min(w / 40, rowH / 55, 1.15), cy = 50 + rowH * (r + 0.5);
              return Array.from({ length: count }, (_, c) => {
                const p = cells[at++];
                const on = !p || p.clear;
                return (
                  <g key={`${r}-${c}`} transform={`translate(${36 + w * (c + 0.5)} ${cy}) scale(${s})`}>
                    {on && <circle r="33" fill={u("lamp")} opacity="0.420" />}
                    <path d="M-18 24 L-12 31 H12 L18 24 Z" fill={u("wood")} />
                    <path d="M-18 -17 H18 V24 H-18 Z" fill={u("wood")} stroke="#3a210c" strokeWidth="0.800" />
                    <path d="M-20 -17 C-14 -20 -8 -27 0 -27 C8 -27 14 -20 20 -17 Z" fill={u("copper")} />
                    <path className="piece-light" d={arch(0, -14.500, 27, 28)} fill={on ? u("win") : u("off")} stroke="#f0c386" strokeWidth="1.100" />
                    <g stroke="#e5a95c" strokeWidth="0.700" opacity="0.850">{[-13, -7.800, -2.600, 2.600, 7.800, 13].map((x) => <path key={x} d={`M${x} 16 V23`} />)}<path d="M-16 19.500 H16" /></g>
                    <path d="M-18.500 15 H18.500" stroke={u("copper")} strokeWidth="1.800" />
                    {p && <text y="7.500" textAnchor="middle" fontSize={"more" in p ? 12 : 17} fontWeight="700" fill={on ? "#5b2f0c" : "#8b9cc6"}>{"more" in p ? p.name : firstLetter(p.name)}</text>}
                  </g>
                );
              });
            })}
            {/* الباب وفوانيسه */}
            <path d="M31 166 H163" stroke={u("copper")} strokeWidth="2.200" opacity="0.850" />
            <circle cx="97" cy="190" r="30" fill={u("lamp")} opacity="0.400" />
            <path d={arch(97, 172, 25, 34)} fill={u("wood")} stroke="#f0c386" strokeWidth="1.300" />
            <path d="M97 173 V206 M88 188 H106" stroke="#3a210c" strokeWidth="0.900" /><circle cx="94.500" cy="193" r="1.100" fill="#ffe2ac" /><circle cx="99.500" cy="193" r="1.100" fill="#ffe2ac" />
            {[74, 120].map((x) => <g key={x}><circle cx={x} cy="182" r="11" fill={u("lamp")} opacity="0.800" /><path d={`M${x - 2.500} 179 h5 l1 7 h-7 Z`} fill={u("win")} stroke="#8a6233" strokeWidth="0.700" /><path d={`M${x - 3.500} 179 L${x} 175.500 L${x + 3.500} 179 Z`} fill={u("copper")} /></g>)}
            <Plant x={47} u={u} /><Plant x={148} u={u} />
            <Base u={u} x={22} w={164} />
          </>
        )}
      </Metals>
    </svg>
  );
}

const BULBS = 11;
const GOODS = ["#ff7e5f", "#3fae79", "#ffd08a", "#4aa3df", "#f4cc93", "#c8472f"];

/** المشروع القائم: محله مفتوح، ولمبات لوحته بقدر هامش الربح، وينطفئ كله مع الخسارة */
export function Shop({ left }: { left: number }) {
  const on = left > 0, lit = left <= 0 ? 0 : Math.max(1, Math.round(Math.min(1, left) * BULBS));
  return (
    <svg viewBox="0 0 200 220">
      <Metals>
        {(u) => (
          <>
            <ellipse cx="100" cy="130" rx="106" ry="94" fill={u("halo")} opacity={0.25 + Math.max(0, left) * 0.6} />
            <path d="M172 92 L190 99 V206 H172 Z" fill={u("side")} />
            <path d="M24 86 H172 V206 H24 Z" fill={u("wall")} />
            {/* اللوحة ولمباتها */}
            <path d="M40 92 V66 C58 34 138 34 156 66 V92 Z" fill={u("wall")} stroke={u("copper")} strokeWidth="3" />
            <path d="M48 90 V69 C64 44 132 44 148 69 V90 Z" fill="#12141d" stroke="#8a6233" strokeWidth="0.700" />
            {Array.from({ length: BULBS }, (_, i) => {
              const t = i / (BULBS - 1), m = 1 - t, x = m ** 3 * 44 + 3 * m * m * t * 61 + 3 * m * t * t * 135 + t ** 3 * 152, y = m ** 3 * 78 + 3 * m * m * t * 30 + 3 * m * t * t * 30 + t ** 3 * 78;
              return <g key={i}>{i < lit && <circle className="piece-bulb" style={{ animationDelay: `${i * 0.16}s` }} cx={x} cy={y} r="8" fill={u("lamp")} />}<circle cx={x} cy={y} r="2.300" fill={i < lit ? "#fff6df" : "#3b3027"} stroke="#8a6233" strokeWidth="0.500" /></g>;
            })}
            <g fill="none" stroke={on ? "#ffd596" : "#5a4a3a"} strokeWidth="2.200" strokeLinejoin="round" strokeLinecap="round">
              {on && <circle cx="98" cy="70" r="24" fill={u("lamp")} stroke="none" opacity="0.450" />}
              <path d="M87 64 H109 L111 84 H85 Z" /><path d="M92.500 67 V62 a5.500 5.500 0 0 1 11 0 V67" />
            </g>
            {/* الواجهة */}
            {on && <rect x="28" y="112" width="140" height="92" fill={u("halo")} />}
            <rect x="34" y="120" width="78" height="62" fill={on ? u("win") : u("off")} stroke={u("copper")} strokeWidth="2.400" />
            {[138, 156, 174].map((y, r) => (
              <g key={y} opacity={on ? 1 : 0.35}>
                <path d={`M36 ${y + 2} H110`} stroke="#6b3f18" strokeWidth="2" />
                {Array.from({ length: 7 }, (_, i) => {
                  const x = 41 + i * 10.600, c = GOODS[(i * 2 + r * 3) % GOODS.length], k = (i + r) % 3;
                  return k === 0 ? <path key={i} d={`M${x - 3} ${y + 1} v-6 l1.800 -2.500 v-3.500 h2.400 v3.500 l1.800 2.500 v6 Z`} fill={c} /> : k === 1 ? <rect key={i} x={x - 3.500} y={y - 8} width="7" height="9" rx="1" fill={c} /> : <circle key={i} cx={x} cy={y - 2.700} r="3.700" fill={c} />;
                })}
              </g>
            ))}
            <path d="M60 121 V181 M86 121 V181" stroke="#8a6233" strokeWidth="1" /><path d="M40 178 L62 124 H72 L50 178 Z" fill="#fff" opacity="0.130" />
            <rect x="32" y="184" width="82" height="22" fill={u("wood")} stroke="#3a210c" strokeWidth="0.600" />
            {[39, 66, 93].map((x) => <rect key={x} x={x} y="188" width="15" height="13" rx="1" fill="none" stroke="#e5a95c" strokeWidth="0.700" opacity="0.700" />)}
            <rect x="124" y="122" width="36" height="84" fill={u("wood")} stroke={u("copper")} strokeWidth="2.200" />
            <rect x="129" y="128" width="26" height="50" rx="1.500" fill={on ? u("win") : u("off")} /><path d="M129 153 H155" stroke="#8a6233" strokeWidth="1" />
            <circle cx="151" cy="186" r="1.900" fill="#ffe2ac" />
            {on && <g className="piece-tag"><path d="M142 128 V136" stroke="#3a210c" strokeWidth="0.700" /><rect x="133" y="136" width="18" height="9" rx="2" fill={u("coral")} /><path d="M138 140.500 L141 143 L146.500 138" fill="none" stroke="#fff" strokeWidth="1.400" strokeLinecap="round" strokeLinejoin="round" /></g>}
            {/* المظلة */}
            {Array.from({ length: 9 }, (_, i) => {
              const a = 24 + (i * 148) / 9, b = 24 + ((i + 1) * 148) / 9, c = 14 + (i * 168) / 9, d = 14 + ((i + 1) * 168) / 9;
              return <path key={i} d={`M${a} 92 H${b} L${d} 113 a${(d - c) / 2} 6 0 0 1 ${c - d} 0 Z`} fill={i % 2 ? u("cream") : u("coral")} />;
            })}
            <rect x="22" y="89.500" width="152" height="3.600" rx="1.600" fill={u("copper")} /><path d="M14 113 H182" stroke="#000" strokeOpacity="0.220" strokeWidth="1.200" />
            <Plant x={118} u={u} /><Plant x={171} u={u} />
            <Base u={u} x={12} w={180} />
          </>
        )}
      </Metals>
    </svg>
  );
}

const FLOOR_H = 24;

/** المشروع تحت التنفيذ: أدواره المبنية منوّرة بقدر الإنجاز، والباقي مخطط منقّط، والرافعة تشيل للدور الجاري */
export function Site({ progress }: { progress: number }) {
  const p = Math.max(0, Math.min(100, progress)) / 100, full = p >= 1;
  const { built, part } = storeys(progress);
  const top = (i: number) => 206 - (i + 1) * FLOOR_H;
  const hook = Math.max(56, top(Math.min(built, STOREYS - 1)) - 14);
  return (
    <svg viewBox="0 0 200 220">
      <Metals>
        {(u) => (
          <>
            <ellipse cx="88" cy="130" rx="100" ry="100" fill={u("halo")} opacity={0.2 + p * 0.7} />
            {/* المخطط */}
            {!full && <g fill="none" stroke="#ffc677" strokeWidth="1" strokeDasharray="3 3" opacity="0.600">{Array.from({ length: STOREYS - built }, (_, k) => <path key={k} d={`M36 ${top(built + k)} H126 V${top(built + k) + FLOOR_H} H36 Z`} />)}</g>}
            {Array.from({ length: built }, (_, i) => (
              <g key={i}>
                <path d={`M126 ${top(i)} L142 ${top(i) + (i === built - 1 ? 5 : 0)} V${top(i) + FLOOR_H} H126 Z`} fill={u("side")} />
                <rect x="36" y={top(i)} width="90" height={FLOOR_H} fill={u("wall")} />
                <rect x="33" y={top(i) - 1} width="96" height="3" rx="1" fill={u("copper")} />
                {[48, 67, 95, 114].map((x) => <g key={x}><circle cx={x} cy={top(i) + 13} r="13" fill={u("lamp")} opacity="0.350" /><rect x={x - 5.500} y={top(i) + 6} width="11" height="13.500" rx="1.200" fill={u("win")} stroke="#8a6233" strokeWidth="0.800" /><path d={`M${x} ${top(i) + 6} v13.500`} stroke="#8a6233" strokeWidth="0.700" /></g>)}
              </g>
            ))}
            {built > 0 && <path d={arch(81, 184, 15, 22)} fill={u("wood")} stroke="#f0c386" strokeWidth="1.100" />}
            {/* الدور الجاري: أعمدة وسقالة وجدار يطلع */}
            {!full && (
              <g>
                <rect x="36" y={top(built) + FLOOR_H - 4 - part * 16} width="90" height={4 + part * 16} fill={u("wall")} />
                <g fill={u("cream")}>{[37, 58, 79, 100, 121].map((x) => <rect key={x} x={x} y={top(built) + 2} width="4" height={FLOOR_H - 2} />)}</g>
                <rect x="33" y={top(built) - 1} width="96" height="3.400" rx="1" fill={u("copper")} />
                <g stroke="#ffb54f" strokeWidth="1.100" fill="none" opacity="0.950"><path d={`M28 206 V${top(built) - 7} M33 206 V${top(built) - 7}`} />{Array.from({ length: built + 1 }, (_, i) => <path key={i} d={`M28 ${top(i)} H33 M28 ${top(i) + FLOOR_H} L33 ${top(i)}`} />)}</g>
              </g>
            )}
            {full ? (
              <g>
                <rect x="31" y="58" width="100" height="5" rx="1.600" fill={u("copper")} /><path d="M60 58 C62 42 72 36 81 33 C90 36 100 42 102 58 Z" fill={u("copper")} /><circle cx="81" cy="44" r="30" fill={u("lamp")} opacity="0.500" />
                <path d="M81 33 V12" stroke="#f0c386" strokeWidth="1.800" strokeLinecap="round" /><path className="piece-flag" d="M82 13 C90 9 96 17 104 13 V24 C96 28 90 20 82 24 Z" fill={u("coral")} />
              </g>
            ) : (
              <g>
                {/* الرافعة */}
                <path d="M158 206 V34 M168 206 V34" stroke="#ffb54f" strokeWidth="2.200" />
                <path d={Array.from({ length: 17 }, (_, i) => `M158 ${34 + i * 10} L168 ${44 + i * 10} M168 ${34 + i * 10} L158 ${44 + i * 10}`).join(" ")} stroke="#d2934a" strokeWidth="0.900" />
                <path d="M46 34 H186 M58 28 H163 M163 14 L58 28 M163 14 L184 32" stroke="#ffb54f" strokeWidth="1.800" strokeLinecap="round" fill="none" />
                <path d={Array.from({ length: 10 }, (_, i) => `M${58 + i * 10.500} 28 L${63.200 + i * 10.500} 34 L${68.500 + i * 10.500} 28`).join(" ")} stroke="#d2934a" strokeWidth="0.900" fill="none" />
                <path d="M157 14 H169 V34 H157 Z" fill={u("copper")} /><rect x="176" y="34" width="12" height="13" rx="1.500" fill={u("floor")} /><rect x="159" y="36" width="12" height="12" rx="1.500" fill={u("win")} stroke="#8a6233" strokeWidth="0.800" />
                <circle cx="163" cy="12" r="9" fill={u("lamp")} className="piece-bulb" /><circle cx="163" cy="12" r="1.800" fill="#ff7e5f" />
                <g className="piece-hook"><path d={`M81 34 V${hook - 9} M81 ${hook - 9} L68 ${hook - 1} M81 ${hook - 9} L94 ${hook - 1}`} stroke="#e8d3ae" strokeWidth="1" fill="none" /><rect x="64" y={hook - 1} width="34" height="5" rx="1" fill={u("coral")} /></g>
                <path d="M150 206 L153 198 H173 L176 206 Z" fill={u("copper")} />
              </g>
            )}
            <Base u={u} x={18} w={170} />
          </>
        )}
      </Metals>
    </svg>
  );
}
