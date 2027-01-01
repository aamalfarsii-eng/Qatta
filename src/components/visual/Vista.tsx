import type { TripLand, VistaKind } from "@/lib/vista";
import { cx } from "../ui";
import { Birthday, Home, House, Island, Occasion, Party, Shop, Site, Trip, type Resident } from "./Pieces";

/** قمر الشهر: يطلع فوق البيت أول الشهر ويعلى مع أيامه */
const path = (t: number) => ({ x: 57 - 21 * t, y: 34 - 19 * Math.sin((t * Math.PI) / 2) });

/** مشهد القسم كامل بعرض الشاشة: مرسوم ثلاثي الأبعاد لحسبة، أنواره وأدواره من أرقام العنصر نفسه */
export function Vista({ kind, left = 1, progress = 0, people = [], days, today = 0, land }: {
  kind: VistaKind;
  /** السفر: طبيعة الوجهة */
  land?: TripLand;
  /** الباقي من الميزانية 0..1 */
  left?: number;
  /** نسبة إنجاز المشروع */
  progress?: number;
  /** المصاريف المشتركة: أهل البيت ومن صفّى منهم */
  people?: Resident[];
  days?: number;
  today?: number;
}) {
  const moon = days ? path(Math.min(1, today / days)) : null;
  return (
    <div aria-hidden className={cx("vista", `is-${kind}`)}>
      <div className="vista-art">
        {kind === "trip" ? <Trip left={left} land={land} /> : kind === "flat" ? <House people={people} /> : kind === "build" ? <Site progress={progress} />
          : kind === "shop" ? <Shop left={left} /> : kind === "party" ? <Party left={left} /> : kind === "birthday" ? <Birthday left={left} />
          : kind === "occasion" ? <Occasion left={left} /> : kind === "island" ? <Island /> : <Home left={left} />}
        {moon && days && (
          <div className="vista-sky">
            {Array.from({ length: days }, (_, i) => { const p = path((i + 1) / days); return <i key={i} data-past={i + 1 <= today || undefined} style={{ left: `${p.x}%`, top: `${p.y}%` }} />; })}
            {today > 0 && <img src="/scenes/moon.webp" alt="" className="vista-moon" style={{ left: `${moon.x}%`, top: `${moon.y}%` }} />}
          </div>
        )}
      </div>
    </div>
  );
}

const MARKS: Record<VistaKind, string> = {
  trip: "M7.5 3h9v3.5h-9zM10.5 3v3.5M6 11.5l1.7-5h8.6l1.7 5M4.5 11.5h15a1 1 0 0 1 1 1v5h-17v-5a1 1 0 0 1 1-1zM5.5 17.5v2.5h2.8v-2.5M15.7 17.5v2.5h2.8v-2.5M6.3 14.5h1.7M16 14.5h1.7M10.5 14.5h3",
  party: "M9 3a4.6 4.6 0 0 1 4.6 4.8c0 2.8-2 5.4-4.6 5.4S4.4 10.6 4.4 7.8A4.6 4.6 0 0 1 9 3zM8 13.2l1 1.3 1-1.3M9 14.5c0 3 2.6 3 2.6 6.5M14.2 6.3A3.9 3.9 0 0 1 19.6 10c0 2.4-1.7 4.5-3.9 4.5-.7 0-1.4-.2-2-.6M15.7 14.5l-.2 1.2c-.3 1.8-3.9 2.6-3.9 5.3",
  birthday: "M4 20.5h16M5.5 20.5V14a1.6 1.6 0 0 1 1.6-1.6h9.8a1.6 1.6 0 0 1 1.6 1.6v6.5M5.5 15.6c1.1 1.2 2.2 1.2 3.3 0s2.1-1.2 3.2 0 2.2 1.2 3.3 0 2.1-1.2 3.2 0M8.4 12.400V9M12 12.400V9M15.6 12.400V9M8.4 5.200c.7.8.7 1.5 0 2.1-.7-.6-.7-1.3 0-2.100zM12 4.200c.7.8.7 1.5 0 2.1-.7-.6-.7-1.3 0-2.100zM15.6 5.200c.7.8.7 1.5 0 2.1-.7-.6-.7-1.3 0-2.100z",
  occasion: "M12 3v2.600M2.5 20.5 4.6 13C8 11.6 10.8 9 12 5.6 13.2 9 16 11.6 19.4 13l2.1 7.500zM4.6 13c2 1.4 3.6 1.4 4.9.2 1.6 1.3 3.4 1.3 5 0 1.3 1.2 2.9 1.2 4.9-.200M9.4 20.500c1.3-1.6 2.2-3.2 2.6-5 .4 1.8 1.3 3.4 2.6 5",
  month: "M3 20.500h18M5 20.500V11l1.2-1.500L7.4 11l1.2-1.500V5.500L10 3.800l1.3 1.7 1.3-1.700L14 5.500v5l1.3-1.3 1.4 1.3 1.3-1.3 1.2 1.300v10M10 20.500V17a1.3 1.3 0 0 1 2.6 0v3.500M10.3 8.500h2M10.3 12h2M16.6 14h.8",
  flat: "M4 20.5V8.5L12 3.5l8 5v12zM4 14.5h16M12 8.5v12M7 11.5h2M15 11.5h2M7 17.5h2M15 17.5h2",
  shop: "M4.5 11v9.5h15V11M3 8.5 5 4h14l2 4.5a2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0zM14 20.5v-6h3v6M7 14.5h4v3H7z",
  island: "M4 11.5h16c-.8 3.200-3.800 5.500-8 5.500s-7.200-2.300-8-5.500zM12 11.5V6.5M12 6.5c-1.800-1.600-3.800-1.600-5 0M12 6.5c1.800-1.600 3.800-1.600 5 0M12 6.5c-.6-1.600-1.800-2.600-3.200-3M12 17v3.500M9 19.5h6",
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
