import { buildStage, lampsLeft } from "@/lib/vista";
import { cx } from "../ui";

export type VistaKind = "trip" | "party" | "birthday" | "occasion" | "month" | "build";

/** موضع كل نور في الصورة (٪ من عرضها وارتفاعها)، من آخر ما ينطفئ إلى أوله */
const LAMPS: Record<Exclude<VistaKind, "build">, { r: number; at: [number, number][] }> = {
  month: { r: 13, at: [[0.9, 53.8], [6.7, 53.7], [12.6, 39.2], [12.6, 50.5], [17.3, 39.3], [17.3, 50.4], [23.7, 57.5], [26.3, 45.9], [33.0, 57.2], [38.9, 59.7], [44.1, 59.5], [51.8, 63.0], [56.5, 62.8]] },
  trip: { r: 11, at: [[38.7, 40.2], [44.7, 42.4], [30.5, 44.6], [37.9, 47.4], [21.5, 50.3], [32.4, 54.2], [13.9, 58.1], [29.6, 63.5], [7.7, 68.6], [29.3, 76.1], [2.1, 82.7], [30.5, 92.5]] },
  party: { r: 12, at: [[0.7, 31.3], [2.5, 35.4], [6.3, 34.6], [9.3, 39.2], [11.8, 37.1], [16.0, 42.1], [17.2, 39.0], [22.6, 44.0], [22.7, 40.1], [28.0, 40.5], [29.2, 45.0], [33.4, 40.3], [35.7, 45.0], [38.6, 39.3], [42.1, 44.2], [43.8, 37.7], [48.4, 42.4], [49.0, 35.5]] },
  birthday: { r: 6, at: [[13.5, 26.0], [13.7, 26.2], [15.9, 25.8], [16.8, 26.4], [19.8, 25.7], [21.2, 26.3], [23.5, 25.8], [24.5, 26.2], [25.4, 25.9]] },
  occasion: { r: 13, at: [[-0.6, 58.5], [4.7, 58.5], [9.9, 58.5], [15.2, 58.5], [20.5, 58.5], [25.7, 58.5], [31.1, 58.6], [36.2, 75.9], [36.3, 58.6], [56.3, 71.6]] },
};

/** قمر الشهر: يطلع من الأفق أول الشهر ويبلغ أعلاه آخره */
const path = (t: number) => ({ x: 61 - 30.5 * t ** 0.9, y: 60 - 37 * Math.sin((t * Math.PI) / 2) });

/**
 * مشهد القسم بعرض الشاشة. الصور مرسومة بإضاءة حقيقية مرتين: مطفأة ومضاءة،
 * وتظهر المضاءة حول الأنوار الباقية فقط، فينطفئ نور كلما صُرف جزء من الميزانية.
 */
export function Vista({ kind, left = 1, progress = 0, days, today = 0 }: {
  kind: VistaKind;
  /** الباقي من الميزانية 0..1 */
  left?: number;
  /** نسبة إنجاز المشروع */
  progress?: number;
  days?: number;
  today?: number;
}) {
  if (kind === "build") {
    const s = buildStage(progress);
    return <Frame kind={kind}><img key={s} src={`/scenes/build${s}.webp`} alt="" decoding="async" className="vista-img" /></Frame>;
  }
  const { r, at } = LAMPS[kind];
  const on = at.slice(0, lampsLeft(left, at.length));
  // الصورة المقصوصة 1050×672، فنصف القطر الرأسي أكبر بالنسبة
  const mask = on.map(([x, y]) => `radial-gradient(ellipse ${r}% ${(r * 1050) / 672}% at ${x}% ${y}%, #000 30%, transparent)`).join(",");
  const moon = days ? path(Math.min(1, today / days)) : null;
  return (
    <Frame kind={kind}>
      {moon && days && (
        <div className="vista-sky">
          {Array.from({ length: days }, (_, i) => { const p = path((i + 1) / days); return <i key={i} data-past={i + 1 <= today || undefined} style={{ left: `${p.x}%`, top: `${p.y}%` }} />; })}
          {today > 0 && <img src="/scenes/moon.webp" alt="" className="vista-moon" style={{ left: `${moon.x}%`, top: `${moon.y}%` }} />}
        </div>
      )}
      <img src={`/scenes/${kind}-off.webp`} alt="" decoding="async" className="vista-img" />
      {on.length > 0 && <img src={`/scenes/${kind}-on.webp`} alt="" decoding="async" className="vista-img vista-lit" style={{ maskImage: mask, WebkitMaskImage: mask }} />}
    </Frame>
  );
}

const Frame = ({ kind, children }: { kind: VistaKind; children: React.ReactNode }) => (
  <div aria-hidden className={cx("vista", `is-${kind}`)}><div className="vista-art">{children}</div></div>
);

const MARKS: Record<VistaKind, string> = {
  trip: "M7.5 3h9v3.5h-9zM10.5 3v3.5M6 11.5l1.7-5h8.6l1.7 5M4.5 11.5h15a1 1 0 0 1 1 1v5h-17v-5a1 1 0 0 1 1-1zM5.5 17.5v2.5h2.8v-2.5M15.7 17.5v2.5h2.8v-2.5M6.3 14.5h1.7M16 14.5h1.7M10.5 14.5h3",
  party: "M9 3a4.6 4.6 0 0 1 4.6 4.8c0 2.8-2 5.4-4.6 5.4S4.4 10.6 4.4 7.8A4.6 4.6 0 0 1 9 3zM8 13.2l1 1.3 1-1.3M9 14.5c0 3 2.6 3 2.6 6.5M14.2 6.3A3.9 3.9 0 0 1 19.6 10c0 2.4-1.7 4.5-3.9 4.5-.7 0-1.4-.2-2-.6M15.7 14.5l-.2 1.2c-.3 1.8-3.9 2.6-3.9 5.3",
  birthday: "M4 20.5h16M5.5 20.5V14a1.6 1.6 0 0 1 1.6-1.6h9.8a1.6 1.6 0 0 1 1.6 1.6v6.5M5.5 15.6c1.1 1.2 2.2 1.2 3.3 0s2.1-1.2 3.2 0 2.2 1.2 3.3 0 2.1-1.2 3.2 0M8.4 12.400V9M12 12.400V9M15.6 12.400V9M8.4 5.200c.7.8.7 1.5 0 2.1-.7-.6-.7-1.3 0-2.100zM12 4.200c.7.8.7 1.5 0 2.1-.7-.6-.7-1.3 0-2.100zM15.6 5.200c.7.8.7 1.5 0 2.1-.7-.6-.7-1.3 0-2.100z",
  occasion: "M12 3v2.600M2.5 20.5 4.6 13C8 11.6 10.8 9 12 5.6 13.2 9 16 11.6 19.4 13l2.1 7.500zM4.6 13c2 1.4 3.6 1.4 4.9.2 1.6 1.3 3.4 1.3 5 0 1.3 1.2 2.9 1.2 4.9-.200M9.4 20.500c1.3-1.6 2.2-3.2 2.6-5 .4 1.8 1.3 3.4 2.6 5",
  month: "M3 20.500h18M5 20.500V11l1.2-1.500L7.4 11l1.2-1.500V5.500L10 3.800l1.3 1.7 1.3-1.700L14 5.500v5l1.3-1.3 1.4 1.3 1.3-1.3 1.2 1.300v10M10 20.500V17a1.3 1.3 0 0 1 2.6 0v3.500M10.3 8.500h2M10.3 12h2M16.6 14h.8",
  build: "M3 20.500h18M6 20.500V9.500h8v11M14 13h4v7.500M9 12.500h2M9 16h2M4 6.500h15M7.5 9.500V3.500L4 6.500M7.5 3.5 17 6.500V9",
};

/** علامة السطر: خط نحاسي يقول نوعه، وحوله قوس بقدر الباقي أو الإنجاز. يحمرّ عند التجاوز */
export const Mark = ({ kind, fill, over = false }: { kind: VistaKind; /** 0..1 */ fill: number; over?: boolean }) => (
  <svg aria-hidden viewBox="0 0 52 52" className="mark" data-over={over || undefined}>
    <circle cx="26" cy="26" r="23.5" className="mark-track" />
    <circle cx="26" cy="26" r="23.5" pathLength="100" strokeDasharray={`${over ? 100 : Math.max(0, Math.min(1, fill)) * 100} 100`} transform="rotate(-90 26 26)" className="mark-arc" />
    <path d={MARKS[kind]} transform="translate(12.5 12) scale(1.125)" className="mark-line" />
  </svg>
);
