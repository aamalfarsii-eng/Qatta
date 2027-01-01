import { useId, type ReactNode } from "react";

export type Paint = (name: string) => string;

const line = { x1: "0", x2: "1" };
const down = { x1: "0", y1: "0", x2: "0", y2: "1" };
const Stops = ({ of }: { of: [number, string, number?][] }) => <>{of.map(([at, color, alpha]) => <stop key={at} offset={at} stopColor={color} stopOpacity={alpha} />)}</>;

/** خامات رسومات حسبة: حجر داكن دافئ ونحاس ونور. كل رسم يأخذ نسخته حتى لا تتعارض المعرّفات */
export function Metals({ children }: { children: (u: Paint) => ReactNode }) {
  const id = useId().replace(/[^\w-]/g, "");
  return (
    <>
      <defs>
        <linearGradient id={`${id}wall`} {...line}><Stops of={[[0, "#4a3222"], [0.3, "#8f6440"], [0.48, "#b98555"], [0.74, "#704a2d"], [1, "#3b2719"]]} /></linearGradient>
        <linearGradient id={`${id}side`} {...line}><Stops of={[[0, "#4d3220"], [1, "#25170f"]]} /></linearGradient>
        <linearGradient id={`${id}copper`} {...line}><Stops of={[[0, "#5b3a18"], [0.4, "#f4cc93"], [0.62, "#d2934a"], [1, "#4a2d11"]]} /></linearGradient>
        <linearGradient id={`${id}arc`} x1="0" y1="0" x2="1" y2="1"><Stops of={[[0, "#f8d9a8"], [0.45, "#c98f4b"], [1, "#6a431c"]]} /></linearGradient>
        <linearGradient id={`${id}wood`} {...down}><Stops of={[[0, "#a86f33"], [0.5, "#7a4b20"], [1, "#4a2b11"]]} /></linearGradient>
        <linearGradient id={`${id}win`} {...down}><Stops of={[[0, "#fff3d6"], [1, "#f0a94f"]]} /></linearGradient>
        <linearGradient id={`${id}off`} {...down}><Stops of={[[0, "#1a2030"], [1, "#0c0f17"]]} /></linearGradient>
        <linearGradient id={`${id}floor`} {...down}><Stops of={[[0, "#3b3a40"], [1, "#0c0e13"]]} /></linearGradient>
        <linearGradient id={`${id}coral`} {...down}><Stops of={[[0, "#ff8a68"], [1, "#c8472f"]]} /></linearGradient>
        <linearGradient id={`${id}cream`} {...down}><Stops of={[[0, "#fff4de"], [1, "#d6b487"]]} /></linearGradient>
        <radialGradient id={`${id}ball`} cx="0.34" cy="0.28" r="0.82"><Stops of={[[0, "#3f74c8"], [0.36, "#1c4690"], [0.76, "#0e2455"], [1, "#081433"]]} /></radialGradient>
        <linearGradient id={`${id}rim`} x1="0" y1="0" x2="1" y2="1"><Stops of={[[0, "#f4cc93", 0.9], [0.45, "#c98f4b", 0.25], [1, "#e5a95c", 0.55]]} /></linearGradient>
        <radialGradient id={`${id}shine`}><Stops of={[[0, "#fff", 0.24], [1, "#fff", 0]]} /></radialGradient>
        <radialGradient id={`${id}halo`}><Stops of={[[0, "#ffb765", 0.34], [0.66, "#ffb765", 0.2], [1, "#ffb765", 0]]} /></radialGradient>
        <radialGradient id={`${id}lamp`}><Stops of={[[0, "#fffaf0"], [0.3, "#ffdc9b", 0.85], [1, "#ffbe66", 0]]} /></radialGradient>
      </defs>
      {children((n) => `url(#${id}${n})`)}
    </>
  );
}
