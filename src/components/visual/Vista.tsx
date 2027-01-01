import { lampsLeft, type VistaKind } from "@/lib/vista";
import { cx } from "../ui";
import { Globe } from "./Globe";
import { House, Shop, Site, type Resident } from "./Pieces";

/** موضع كل نور في الصورة (٪ من عرضها وارتفاعها)، من آخر ما ينطفئ إلى أوله */
const LAMPS: Record<Exclude<VistaKind, "trip" | "flat" | "shop" | "build">, { r: number; at: [number, number][] }> = {
  month: { r: 13, at: [[0.9, 43.0], [6.7, 42.9], [12.6, 31.3], [12.6, 40.3], [17.3, 31.3], [17.3, 40.2], [23.7, 45.9], [26.3, 36.7], [33.0, 45.7], [38.9, 47.6], [44.1, 47.5], [51.8, 50.3], [56.5, 50.1]] },
  party: { r: 12, at: [[0.7, 25.0], [2.5, 28.2], [6.3, 27.6], [9.3, 31.3], [11.8, 29.7], [16.0, 33.6], [17.2, 31.1], [22.6, 35.2], [22.7, 32.0], [28.0, 32.3], [29.2, 35.9], [33.4, 32.1], [35.7, 36.0], [38.6, 31.4], [42.1, 35.3], [43.8, 30.1], [48.4, 33.8], [49.0, 28.3]] },
  birthday: { r: 6, at: [[13.5, 20.8], [13.7, 21.0], [15.9, 20.6], [16.8, 21.0], [19.8, 20.5], [21.2, 21.0], [23.5, 20.6], [24.5, 20.9], [25.4, 20.7]] },
  occasion: { r: 13, at: [[-0.6, 46.7], [4.7, 46.7], [9.9, 46.7], [15.2, 46.7], [20.5, 46.7], [25.7, 46.7], [31.1, 46.8], [36.2, 60.6], [36.3, 46.8], [56.3, 57.2]] },
};

/** قمر الشهر: يطلع من الأفق أول الشهر ويبلغ أعلاه آخره */
const path = (t: number) => ({ x: 61 - 30.5 * t ** 0.9, y: 48 - 29.5 * Math.sin((t * Math.PI) / 2) });

/**
 * مشهد القسم بعرض الشاشة. الصور مرسومة بإضاءة حقيقية مرتين: مطفأة ومضاءة،
 * وتظهر المضاءة حول الأنوار الباقية فقط، فينطفئ نور كلما صُرف جزء من الميزانية.
 */
export function Vista({ kind, left = 1, progress = 0, people = [], days, today = 0 }: {
  kind: VistaKind;
  /** الباقي من الميزانية 0..1 */
  left?: number;
  /** نسبة إنجاز المشروع */
  progress?: number;
  /** المصاريف المشتركة: أهل البيت ومن صفّى منهم */
  people?: Resident[];
  days?: number;
  today?: number;
}) {
  // رسومات مخصوصة لحسبة: قطعة واحدة واقفة على أرض المشهد، تتغير مع الأرقام
  if (kind === "trip" || kind === "flat" || kind === "shop" || kind === "build") return (
    <div aria-hidden className={cx("vista has-piece", `is-${kind}`)}>
      <div className="piece">
        {kind === "trip" ? <Globe left={Math.max(0, Math.min(1, left))} /> : kind === "flat" ? <House people={people} /> : kind === "shop" ? <Shop left={left} /> : <Site progress={progress} />}
      </div>
    </div>
  );
  const { r, at } = LAMPS[kind];
  const on = at.slice(0, lampsLeft(left, at.length));
  // الصورة المقصوصة 1050×842، فنصف القطر الرأسي أكبر بالنسبة
  const mask = on.map(([x, y]) => `radial-gradient(ellipse ${r}% ${(r * 1050) / 842}% at ${x}% ${y}%, #000 30%, transparent)`).join(",");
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
  flat: "M4 20.5V8.5L12 3.5l8 5v12zM4 14.5h16M12 8.5v12M7 11.5h2M15 11.5h2M7 17.5h2M15 17.5h2",
  shop: "M4.5 11v9.5h15V11M3 8.5 5 4h14l2 4.5a2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0zM14 20.5v-6h3v6M7 14.5h4v3H7z",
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
