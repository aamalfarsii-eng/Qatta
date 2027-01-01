"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { lampsLeft, rooms, storeys, TRIP_ART, type TripLand } from "@/lib/vista";
import { cx } from "../ui";

/** شباك في البيت المشترك: حرف صاحبه، ومنوّر إذا ما عليه شي */
export interface Resident { name: string; clear: boolean }
type At = [number, number];

/** مواضع الأنوار في الصور (٪ من عرضها وارتفاعها)، تطبعها سكربتات الرسم. من آخر ما ينطفئ إلى أوله */
const LAMPS: Record<"shop" | "party" | "birthday" | "occasion" | "month", { r: number; at: At[]; /** ما يبقى منوّرًا ما دام فيه نور واحد */ rest: string }> = {
  shop: { r: 1.9, rest: "linear-gradient(transparent 37%, #000 41%),radial-gradient(ellipse 7% 7% at 27.4% 35%, #000 70%, transparent)", at: [[15.4, 34.3], [16, 32.2], [17.6, 30.3], [20.3, 28.8], [23.7, 27.7], [27.4, 27.3], [31.2, 27.6], [34.6, 28.5], [37.4, 30], [39.1, 31.9], [39.8, 34]] },
  party: { r: 2, rest: "radial-gradient(ellipse 15.5% 21% at 27.9% 62%, #000 84%, transparent),linear-gradient(transparent 69%, #000 71%),linear-gradient(90deg, transparent 47%, #000 50%)", at: [[11.2, 67.7], [11.2, 63.9], [11.2, 60], [11.2, 56.2], [11.3, 52.6], [12.4, 49.1], [14.3, 46], [17, 43.3], [20.2, 41.3], [24, 40.1], [27.9, 39.7], [31.8, 40.1], [35.5, 41.3], [38.8, 43.3], [41.5, 46], [43.4, 49.1], [44.4, 52.6], [44.6, 56.2], [44.6, 60], [44.6, 63.9], [44.6, 67.7]] },
  birthday: { r: 3, rest: "linear-gradient(transparent 46%, #000 54%),linear-gradient(90deg, transparent 50%, #000 56%)", at: [[25, 43.9], [25.8, 34.6], [22.9, 34.7], [29.1, 34.7], [21.8, 35], [31.2, 35], [17.5, 44.1], [34.2, 44.1]] },
  occasion: { r: 9, rest: "linear-gradient(90deg, transparent 49%, #000 53%)", at: [[28.6, 58.4], [19.1, 58.3], [39.3, 58.3], [19, 71.1], [35.3, 71.1], [16, 72.4], [35.6, 72.4], [12.4, 74], [35.9, 74]] },
  month: { r: 7, rest: "linear-gradient(90deg, transparent 47%, #000 51%),radial-gradient(ellipse 7% 17% at 25.5% 65%, #000 60%, transparent)", at: [[14, 61.8], [36.9, 61.8], [25, 44], [33.4, 44], [41, 44]] },
};
const WINDOWS: Record<number, At[]> = {
  4: [[15.7, 32.8], [30.9, 32.4], [15.7, 51.2], [30.9, 51.2]],
  6: [[13.4, 33.1], [23.4, 32.9], [33.6, 32.6], [13.4, 51.3], [23.4, 51.4], [33.6, 51.4]],
  9: [[13.7, 30.3], [23.6, 30.1], [33.8, 29.8], [13.7, 42.4], [23.6, 42.4], [33.8, 42.3], [13.7, 54.6], [23.6, 54.6], [33.8, 54.7]],
  12: [[12.5, 30.4], [19.9, 30.2], [27.4, 30], [35.1, 29.8], [12.5, 42.5], [19.9, 42.4], [27.4, 42.4], [35.1, 42.3], [12.5, 54.6], [19.9, 54.6], [27.4, 54.7], [35.1, 54.8]],
};
/** مواضع القطع المتحركة: يسار، أعلى، عرض، ارتفاع (٪) */
const SPRITES: Record<string, [number, number, number, number]> = {
  bdb1: [53.0, 43.5, 11.1, 21.7],
  bdb2: [1.0, 33.4, 9.7, 28.8],
  c1: [16.6, 12.7, 16.2, 7.6],
  c2: [44.2, 14.0, 11.4, 5.0],
  load0: [27.3, 22.6, 7.0, 16.1],
  load1: [27.3, 22.6, 7.0, 16.1],
  load2: [27.3, 22.6, 7.0, 16.1],
  load3: [27.3, 22.6, 7.0, 16.1],
  load4: [27.3, 22.6, 7.0, 15.5],
  load5: [27.3, 22.6, 7.0, 9.3],
  loader: [56.8, 58.7, 43.2, 28.8],
  pickup: [0.0, 60.3, 100.0, 25.5],
  ptb1: [44.6, 42.4, 9.8, 22.8],
  ptb2: [0.0, 39.5, 8.1, 27.7],
};

const glow = (at: At[], r: number) => at.map(([x, y]) => `radial-gradient(ellipse ${r}% ${(r * 1050) / 1002}% at ${x}% ${y}%, #000 45%, transparent)`).join(",");

/** صورة لها نسخة للصبح ونسخة لليل، والجهاز ينزّل نسخة المظهر المختار فقط */
const looks = (src: string): CSSProperties => ({ "--day": `url(/scenes/day/${src}.webp)`, "--night": `url(/scenes/night/${src}.webp)` }) as CSSProperties;
const Pic = ({ src, className, mask }: { src: string; className?: string; mask?: string }) => (
  <i className={cx("vista-img", className)} style={{ ...looks(src), maskImage: mask, WebkitMaskImage: mask }} />
);
/** قطعة تتحرك فوق المشهد */
const Sprite = ({ src, move }: { src: string; move: string }) => {
  const s = SPRITES[src];
  return s ? <i className={cx("vista-sprite", move)} style={{ ...looks(src), left: `${s[0]}%`, top: `${s[1]}%`, width: `${s[2]}%`, height: `${s[3]}%` }} /> : null;
};
const Clouds = () => <><Sprite src="c1" move="go-drift" /><Sprite src="c2" move="go-drift is-slow" /></>;

/** صورة مطفأة وفوقها المضاءة حول الأنوار الباقية فقط. الأنوار فردي وزوجي، فتتلألأ بالتناوب */
function Lit({ kind, left }: { kind: keyof typeof LAMPS; left: number }) {
  const { r, at, rest } = LAMPS[kind];
  const on = at.slice(0, lampsLeft(left, at.length));
  return (
    <>
      <Pic src={`${kind}-off`} />
      {on.length > 0 && <Pic src={`${kind}-on`} className="vista-lit" mask={`${rest},${glow(on, r)}`} />}
      {on.length > 1 && [0, 1].map((k) => <Pic key={k} src={`${kind}-on`} className={cx("vista-blink", k > 0 && "is-odd")} mask={glow(on.filter((_, i) => i % 2 === k), r)} />)}
    </>
  );
}

/** المشروع القائم: لمبات لوحة المحل بقدر الربح، وينطفئ كله مع الخسارة، وونيت التوصيل يمر قدامه */
export const Shop = ({ left }: { left: number }) => <><Lit kind="shop" left={left} /><Clouds /><Sprite src="pickup" move="go-drive" /></>;
/** الحفلة: لمبات المسرح بقدر الباقي */
export const Party = ({ left }: { left: number }) => <><Lit kind="party" left={left} /><Clouds /><Sprite src="ptb1" move="go-float" /><Sprite src="ptb2" move="go-float is-slow" /><i className="vista-smoke" style={{ left: "60.5%", top: "67%" }} /></>;
/** الميلاد: شموع الكيكة بقدر الباقي */
export const Birthday = ({ left }: { left: number }) => <><Lit kind="birthday" left={left} /><Clouds /><Sprite src="bdb1" move="go-float" /><Sprite src="bdb2" move="go-float is-slow" /></>;
/** المناسبة: ثريات الخيمة وفوانيس المدخل بقدر الباقي */
export const Occasion = ({ left }: { left: number }) => <><Lit kind="occasion" left={left} /><Clouds /></>;
/** مصروف البيت: شبابيك بيت العائلة بقدر الباقي */
/** مشهد «نظرة عامة»: جزيرة طايرة فوق الغيوم، صورة وحدة بدون أنوار مربوطة بأي رقم */
export const Island = () => <><Pic src="island" /><Clouds /></>;
export const Home = ({ left }: { left: number }) => <><Lit kind="month" left={left} /><Clouds /></>;

/** مشروع تحت التنفيذ: يطلع دورًا دورًا مع الإنجاز، وحمولة الرافعة والشيول يتحركون لين يخلص */
export const Site = ({ progress }: { progress: number }) => {
  const n = storeys(progress);
  return <><Pic src={`build${n}`} /><Clouds />{n < 6 && <><Sprite src={`load${n}`} move="go-swing" /><Sprite src="loader" move="go-shuttle" /></>}</>;
};

const firstLetter = (name: string) => [...name.trim().replace(/^ال(?=\S{2})/, "")][0]?.toUpperCase() ?? "";

/** المصاريف المشتركة: بيت لكل واحد فيه روشن بحرفه، ينوّر إذا صفّى نصيبه ويبقى مطفيًا ما دام عليه تحويل */
export function House({ people }: { people: Resident[] }) {
  const n = rooms(people.length), at = WINDOWS[n];
  const cells = people.length > n ? [...people.slice(0, n - 1), { name: "", clear: people.slice(n - 1).every((p) => p.clear), more: people.length - n + 1 }] : people;
  const on = at.filter((_, i) => cells[i]?.clear);
  // الحوش والباب والجيران منوّرين دائمًا
  const mask = ["linear-gradient(transparent 60%, #000 64%),linear-gradient(90deg, transparent 47%, #000 50%)", on.length ? glow(on, n > 9 ? 4 : n > 4 ? 5.2 : 7.5) : ""].filter(Boolean).join(",");
  return (
    <>
      <Pic src={`home${n}-off`} />
      <Pic src={`home${n}-on`} className="vista-lit" mask={mask} />
      <Clouds />
      <i className="vista-smoke" style={{ left: "80.5%", top: "70%" }} />
      {cells.map((p, i) => <b key={i} className="vista-letter" data-on={p.clear || undefined} style={{ left: `${at[i][0]}%`, top: `${at[i][1]}%`, fontSize: n > 6 ? "3.3cqw" : "4.4cqw" }}>{"more" in p ? `+${p.more}` : firstLetter(p.name)}</b>)}
    </>
  );
}

/** السفر: سيارة العائلة على طريق البحر، مقطع قصير يدور. فنار الطريق يخفت كلما صُرف من الميزانية */
export function Trip({ left, land = "sea" }: { left: number; /** طبيعة الوجهة: لغير البحر صورة ثابتة خاصة بها إن وُجدت */ land?: TripLand }) {
  const own = land !== "sea" && TRIP_ART.has(land);
  const ref = useRef<HTMLVideoElement>(null);
  const [look, setLook] = useState<"day" | "night" | null>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    const read = () => setLook(root.dataset.sky ? "day" : "night");
    read();
    const mo = new MutationObserver(read);
    mo.observe(root, { attributes: true, attributeFilter: ["data-sky", "data-theme"] });
    return () => mo.disconnect();
  }, []);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    // يقف إذا خرج من الشاشة، ولو منع الجوال التشغيل تبقى الصورة
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => undefined); else v.pause(); });
    io.observe(v);
    return () => io.disconnect();
  }, [look]);
  if (own) return <Pic src={`trip-${land}`} />;
  return (
    <>
      <Pic src="trip" />
      {look && <video key={look} ref={ref} src={`/scenes/${look}/trip.mp4`} muted loop playsInline autoPlay disablePictureInPicture disableRemotePlayback tabIndex={-1} className="vista-video" onPlaying={(e) => { e.currentTarget.dataset.on = ""; }} />}
      <i className="vista-beacon" style={{ opacity: Math.max(0, Math.min(1, left)) }} />
    </>
  );
}
