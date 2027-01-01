import { lampsLeft, rooms, storeys } from "@/lib/vista";

/** شباك في البيت المشترك: حرف صاحبه، ومنوّر إذا ما عليه شي */
export interface Resident { name: string; clear: boolean }

/** مواضع الأنوار في الصور (٪ من عرضها وارتفاعها)، يطبعها سكربت الرسم objs.py */
const BULBS: [number, number][] = [[12.4, 34.1], [12.8, 32.0], [13.9, 30.2], [15.8, 28.7], [18.2, 27.8], [20.9, 27.4], [23.6, 27.6], [26.1, 28.5], [28.2, 29.9], [29.5, 31.8], [30.0, 33.9]];
const WINDOWS: Record<number, [number, number][]> = {
  4: [[14.8, 28.5], [27.4, 28.2], [15.0, 48.0], [27.6, 48.4]],
  6: [[13.0, 28.8], [21.2, 28.6], [29.8, 28.4], [13.3, 48.1], [21.4, 48.4], [29.9, 48.6]],
  9: [[13.3, 25.8], [21.5, 25.5], [30.0, 25.3], [13.5, 38.7], [21.6, 38.8], [30.1, 38.8], [13.7, 51.5], [21.8, 51.8], [30.2, 52.1]],
  12: [[12.3, 25.9], [18.4, 25.7], [24.7, 25.5], [31.2, 25.3], [12.5, 38.8], [18.6, 38.8], [24.8, 38.8], [31.3, 38.8], [12.7, 51.5], [18.7, 51.7], [24.9, 52.0], [31.4, 52.2]],
};

const glow = (at: [number, number][], r: number) => at.map(([x, y]) => `radial-gradient(ellipse ${r}% ${(r * 1050) / 842}% at ${x}% ${y}%, #000 55%, transparent)`).join(",");
const Img = ({ src, className = "", mask, opacity }: { src: string; className?: string; mask?: string; opacity?: number }) => (
  <img src={`/scenes/${src}.webp`} alt="" decoding="async" className={`vista-img ${className}`} style={{ maskImage: mask, WebkitMaskImage: mask, opacity }} />
);

/** السفر: كرة نحاسية، مدنها تخفت كلما صُرف من الميزانية، وطائرة على مدارها */
export const Trip = ({ left }: { left: number }) => (
  <>
    <Img src="globe-off" />
    {left > 0 && <div className="vista-share" style={{ opacity: 0.4 + 0.6 * Math.min(1, left) }}><Img src="globe-on" className="vista-lit" /></div>}
    <Img src="globe-plane" className="vista-plane" />
  </>
);

/** المشروع القائم: لمبات لوحة المحل بقدر الربح، وينطفئ كله مع الخسارة */
export const Shop = ({ left }: { left: number }) => {
  const lit = lampsLeft(left, BULBS.length);
  // ما تحت اللوحة ينوّر كله، واللوحة لمبة لمبة
  const mask = `linear-gradient(transparent 38%, #000 42%),radial-gradient(ellipse 5% 6.5% at 20.9% 34%, #000 70%, transparent),${glow(BULBS.slice(0, lit), 1.4)}`;
  return <><Img src="store-off" />{lit > 0 && <Img src="store-on" className="vista-lit" mask={mask} />}</>;
};

/** مشروع تحت التنفيذ: الأدوار المكتملة مبنية ومنوّرة، والباقي هيكل */
export const Site = ({ progress }: { progress: number }) => <Img src={`site-${storeys(progress)}`} />;

const firstLetter = (name: string) => [...name.trim().replace(/^ال(?=\S{2})/, "")][0]?.toUpperCase() ?? "";

/** المصاريف المشتركة: بيت لكل واحد فيه روشن بحرفه، ينوّر إذا صفّى نصيبه ويبقى مطفيًا ما دام عليه تحويل */
export function House({ people }: { people: Resident[] }) {
  const n = rooms(people.length), at = WINDOWS[n];
  const cells = people.length > n ? [...people.slice(0, n - 1), { name: "", clear: people.slice(n - 1).every((p) => p.clear), more: people.length - n + 1 }] : people;
  const r = n > 6 ? 4.4 : 5.6;
  const on = at.filter((_, i) => cells[i]?.clear);
  // الباب وفوانيسه منوّرة دائمًا
  const mask = ["linear-gradient(transparent 58%, #000 62%)", on.length ? glow(on, r) : ""].filter(Boolean).join(",");
  return (
    <>
      <Img src={`home${n}-off`} />
      <Img src={`home${n}-on`} className="vista-lit" mask={mask} />
      {cells.map((p, i) => <b key={i} className="vista-letter" data-on={p.clear || undefined} style={{ left: `${at[i][0]}%`, top: `${at[i][1]}%`, fontSize: n > 6 ? "2.9cqw" : "3.7cqw" }}>{"more" in p ? `+${p.more}` : firstLetter(p.name)}</b>)}
    </>
  );
}
