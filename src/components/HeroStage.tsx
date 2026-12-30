"use client";

// رأس حسبة الحي: الشعار ينكتب بالنور، وحصّوله يسلّم ويقول خبرًا من أرقامك، وخلفه مشهد يتغير معها.
// الحركة كلها transform وopacity في globals.css، وتقف مع «تقليل الحركة».

import { createContext, useContext, useEffect, useRef, useState, type CSSProperties } from "react";
import { firstName, greeting, type HeroStory, type Scene } from "@/lib/heroFacts";
import { BrandSignature } from "./brand/BrandMark";
import { Mascot } from "./art/Mascot";
import { cx } from "./ui";

/** اسم صاحب الحساب، ليصل للمشهد داخل «مصروف البيت» أيضًا */
export const HeroName = createContext("");

export function LightLogo() {
  return (
    <span className="ink" dir="ltr">
      <span className="ink-word"><BrandSignature width={150} priority /></span>
      <span aria-hidden className="ink-shine"><i /></span>
      <span aria-hidden className="ink-box"><i className="ink-pen" /></span>
    </span>
  );
}

export function HeroStage({ story }: { story: HeroStory }) {
  const name = firstName(useContext(HeroName));
  const { scene, fill, facts, worry } = story;
  const [n, setN] = useState(0);
  const [hop, setHop] = useState(false);
  const timer = useRef(0);
  useEffect(() => {
    if (facts.length < 2) return;
    const id = window.setInterval(() => setN((x) => x + 1), 4500);
    return () => window.clearInterval(id);
  }, [facts.length]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const poke = () => {
    setN((x) => x + 1);
    setHop(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHop(false), 1800);
  };
  const fact = facts[n % (facts.length || 1)];
  const coins = (scene === "home" || scene === "shop") && fill > 0;
  return (
    <div className="hero-stage relative flex h-[116px] items-end justify-between gap-1 px-5">
      <span aria-hidden className="hero-beam" />
      <div className="min-w-0 flex-1 self-center text-start">
        <p className="text-sm font-semibold leading-5">{greeting(new Date().getHours())}</p>
        {name && <p translate="no" className="truncate font-display text-xl font-bold leading-7">{name}</p>}
        {/* النص مترجم جاهز من heroFacts */}
        {fact && <p translate="no" className="hero-say"><span key={fact} className="hero-say-text">{fact}</span></p>}
      </div>
      <div className="relative h-[116px] w-[156px] shrink-0 min-[375px]:w-[172px]">
        <SceneArt scene={scene} fill={fill} />
        {coins && <span aria-hidden className="hero-coins"><i /><i /></span>}
        <button type="button" onClick={poke} aria-label="حصّوله، اضغط لخبر آخر" className="hero-pet">
          <Mascot mood={hop ? "party" : worry ? "think" : "hello"} size={92} level={scene === "home" ? fill : undefined} />
        </button>
      </div>
    </div>
  );
}

const CONFETTI = [12, 40, 66, 98, 128, 152];

/** الرسم مصمم للعربية (المشهد يسار حصّوله) وينعكس بالإنجليزية */
function SceneArt({ scene, fill }: { scene: Scene; fill: number }) {
  const floors = Math.round(fill * 5);
  return (
    <svg aria-hidden viewBox="0 0 172 116" className={cx("hero-art", `hero-art-${scene}`)} style={{ "--fill": fill } as CSSProperties}>
      <ellipse cx="80" cy="108" rx="84" ry="6" fill="rgb(0 0 0 / 0.22)" />
      {scene === "build" && (
        <>
          <path d="M12 106V41h50v65M12 54h50M12 67h50M12 80h50M12 93h50" fill="none" stroke="rgb(255 255 255 / 0.38)" strokeWidth="1.5" strokeDasharray="4 4" />
          {Array.from({ length: floors }, (_, i) => (
            <g key={i} className="ha-floor" style={{ animationDelay: `${0.25 + i * 0.22}s` }}>
              <rect x="12" y={94 - i * 13} width="50" height="12" rx="2" fill={i % 2 ? "#cfe3f8" : "#eef5fd"} />
              {[0, 1, 2].map((j) => <rect key={j} className="ha-win" style={{ animationDelay: `${-(i * 2 + j) * 1.3}s` }} x={18 + j * 14} y={97 - i * 13} width="8" height="6" rx="1.2" fill="#ffc46b" />)}
            </g>
          ))}
          {floors < 5 ? (
            <>
              <path d="M76 106V20M4 26h86M76 10 50 26M76 10l12 16M76 10v14" stroke="#ffb14a" strokeWidth="3" strokeLinecap="round" fill="none" />
              <g className="ha-trolley"><path d="M36 26v7" stroke="#fff" strokeWidth="1.5" /><rect x="27" y="33" width="18" height="5" rx="1.5" fill="var(--color-saffron-500)" /></g>
            </>
          ) : (
            <g className="ha-flag"><path d="M37 41V18" stroke="#fff" strokeWidth="2" strokeLinecap="round" /><path d="M38 18l18 6-18 6z" fill="#74f0cf" /></g>
          )}
        </>
      )}
      {scene === "trip" && (
        <>
          <path d="M0 106 30 70l16 18 22-32 34 50z" fill="rgb(255 255 255 / 0.13)" />
          <path d="M166 40Q92-12 20 46" fill="none" stroke="rgb(255 255 255 / 0.7)" strokeWidth="2" strokeDasharray="1 7" strokeLinecap="round" />
          <g className="ha-pin"><path d="M20 78C5 60 10 47 20 47s15 13 0 31z" fill="#ffd27a" /><circle cx="20" cy="58" r="4.5" fill="#6a2b52" /></g>
          <g className="ha-plane"><path d="M-15-2 10-4q10 2 10 4t-10 4L-15 2z" fill="#fff" /><path d="M3-3-7-17h6l12 14zM3 3-7 17h6L11 3zM-13-2l-6-7h5l6 7z" fill="#d9e6f5" /></g>
        </>
      )}
      {scene === "party" && [["#ffd27a", 18, 38], ["#74f0cf", 42, 24], ["#ff9a8a", 64, 44]].map(([c, x, y], i) => (
        <g key={i} className="ha-balloon" style={{ animationDelay: `${-i * 1.1}s` }}>
          <path d={`M${x} ${+y + 16}Q${+x + 6} ${+y + 36} 42 104`} stroke="rgb(255 255 255 / 0.55)" strokeWidth="1.3" fill="none" />
          <ellipse cx={x} cy={y} rx="13" ry="16" fill={String(c)} /><ellipse cx={+x - 4} cy={+y - 6} rx="3" ry="5" fill="rgb(255 255 255 / 0.5)" />
        </g>
      ))}
      {(scene === "party" || (scene === "trip" && fill >= 1)) && CONFETTI.map((x, i) => <rect key={x} className="ha-confetti" style={{ animationDelay: `${-i * 0.9}s` }} x={x} y="0" width="4" height="7" rx="1" fill={["#ffd27a", "#74f0cf", "#fff"][i % 3]} />)}
      {scene === "home" && (
        <>
          <g className="ha-smoke" fill="rgb(255 255 255 / 0.45)"><circle cx="58" cy="38" r="4" /><circle cx="61" cy="30" r="5.5" /></g>
          <path d="M53 42h9v20h-9z" fill="#d9e6f5" />
          <path d="M14 68h54v38H14z" fill="#eef5fd" /><path d="M6 70 41 38l35 32z" fill="var(--color-saffron-500)" strokeLinejoin="round" />
          <path d="M34 106V88q0-7 7-7t7 7v18z" fill="#245d9d" />
          <rect className="ha-win" x="19" y="77" width="11" height="11" rx="2" fill="#ffc46b" /><rect className="ha-win" style={{ animationDelay: "-3s" }} x="53" y="77" width="11" height="11" rx="2" fill="#ffc46b" />
        </>
      )}
      {scene === "shop" && (
        <>
          <path d="M10 56h62v50H10z" fill="#eef5fd" />
          <path d="M8 44h66l6 18H2z" fill="#fff" /><path d="M8 44h11l-3 18H2zM30 44h11v18H29zM52 44h11l3 18H54z" fill="var(--color-saffron-500)" />
          <rect className="ha-win" x="16" y="70" width="26" height="22" rx="2.5" fill="#ffc46b" /><path d="M49 106V72h17v34z" fill="#245d9d" /><circle cx="53" cy="90" r="1.6" fill="#fff" />
        </>
      )}
    </svg>
  );
}
