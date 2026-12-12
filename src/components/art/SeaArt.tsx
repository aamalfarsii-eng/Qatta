/* رسومات حسبة: مشاهد بحرية مرسومة يدوياً (سفينة الداو، الموج، المرساة، المحار، المنارة).
   الألوان من متغيرات الثيم، فتتبدل مع المظهر المختار. */

type ArtProps = { className?: string };

const CORAL = "var(--color-saffron-500)";
const DEEP = "var(--color-teal-900)";
const MID = "var(--color-teal-700)";
const LIGHT = "var(--color-teal-100)";
const FOAM = "var(--color-sand-50)";

/** سفينة داو بشراع مثلثي: الصاري مائل والبدن مقوّس كما في سفن الخليج */
function Dhow({ x, y, s = 1, hull = DEEP, sail = FOAM }: { x: number; y: number; s?: number; hull?: string; sail?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-2 -46 L1 0" stroke={hull} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M-14 -40 C4 -52 22 -40 30 -6 C14 -10 0 -12 -16 -8 C-10 -20 -10 -30 -14 -40Z" fill={sail} />
      <path d="M-14 -40 C-10 -30 -10 -20 -16 -8" stroke={hull} strokeOpacity=".35" strokeWidth="1" fill="none" />
      <path d="M-30 -4 C-20 6 22 6 34 -6 L36 -9 C20 -2 -14 -1 -32 -8Z" fill={hull} />
      <path d="M28 -7 L40 -16" stroke={hull} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M2 -46 L8 -50 L2 -52Z" fill={CORAL} />
    </g>
  );
}

/** المشهد العلوي للوحة الرئيسية: شمس مرجانية تغيب خلف ثلاث طبقات موج، وداو على الأفق */
export function SeaHorizon({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 400 120" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden>
      <circle cx="96" cy="58" r="26" fill={CORAL} opacity=".9" />
      <circle cx="96" cy="58" r="40" fill={CORAL} opacity=".12" />
      <path d="M262 30 q5 -5 10 0 q5 -5 10 0" stroke={FOAM} strokeOpacity=".7" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <path d="M290 20 q4 -4 8 0 q4 -4 8 0" stroke={FOAM} strokeOpacity=".5" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d="M0 70 C40 64 70 74 110 70 S190 62 230 68 S320 74 400 66 V120 H0Z" fill="var(--hero-1)" opacity=".55" />
      <g className="art-bob"><Dhow x={250} y={72} s={0.62} hull="var(--hero-3)" sail={FOAM} /></g>
      <path d="M0 84 C50 78 80 90 130 86 S220 76 270 84 S350 92 400 82 V120 H0Z" fill="var(--hero-2)" opacity=".85" />
      <path d="M0 104 C46 98 92 110 140 105 S236 96 284 104 S360 112 400 102 V120 H0Z" fill="var(--color-sand-50)" />
      <path d="M150 100 q10 -4 20 0 M300 97 q8 -3 16 0 M40 102 q8 -3 16 0" stroke={FOAM} strokeOpacity=".3" strokeWidth="1.2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** لا أحداث بعد: داو صغير ينتظر على ماء ساكن */
export function ArtCalmBoat({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 200 120" className={className} aria-hidden>
      <circle cx="148" cy="38" r="16" fill={CORAL} opacity=".85" />
      <path d="M20 88 C60 82 90 94 130 88 S170 84 186 88" stroke={MID} strokeOpacity=".35" strokeWidth="2" fill="none" strokeLinecap="round" />
      <g className="art-bob"><Dhow x={92} y={86} s={1} /></g>
      <path d="M36 100 q12 -5 24 0 M118 102 q10 -4 20 0 M76 108 q8 -3 16 0" stroke={MID} strokeOpacity=".4" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** لا بنود بعد: محارة مفتوحة فيها لؤلؤة واحدة، أول مصروف */
export function ArtShell({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 200 120" className={className} aria-hidden>
      <path d="M40 92 C70 86 130 86 160 92" stroke={MID} strokeOpacity=".3" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M62 84 C60 60 80 42 100 42 C120 42 140 60 138 84Z" fill={LIGHT} />
      <path d="M100 42 L100 84 M100 42 L78 82 M100 42 L122 82 M100 42 L66 74 M100 42 L134 74" stroke={MID} strokeOpacity=".35" strokeWidth="1.5" />
      <path d="M58 86 C70 98 130 98 142 86 C128 90 72 90 58 86Z" fill={DEEP} />
      <circle cx="100" cy="80" r="9" fill={FOAM} stroke={DEEP} strokeOpacity=".15" />
      <circle cx="97" cy="77" r="2.5" fill="#fff" />
      <path d="M150 50 l3 -7 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3z" fill={CORAL} />
    </svg>
  );
}

/** الحساب مصفّى: مرساة مستقرة وقارب راسٍ */
export function ArtAnchor({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 200 120" className={className} aria-hidden>
      <path d="M20 46 C60 40 140 52 180 44" stroke={MID} strokeOpacity=".3" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M100 30 V96" stroke={DEEP} strokeWidth="5" strokeLinecap="round" />
      <circle cx="100" cy="24" r="7" fill="none" stroke={DEEP} strokeWidth="4" />
      <path d="M84 44 H116" stroke={DEEP} strokeWidth="5" strokeLinecap="round" />
      <path d="M68 76 C70 96 90 102 100 102 C110 102 130 96 132 76" stroke={DEEP} strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M62 80 L68 70 L76 80Z M124 80 L132 70 L138 80Z" fill={DEEP} />
      <circle cx="152" cy="30" r="12" fill={CORAL} opacity=".9" />
    </svg>
  );
}

/** أضف مشاركين: قاربان متجاوران */
export function ArtTwoBoats({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 200 120" className={className} aria-hidden>
      <path d="M16 92 C60 86 100 98 140 92 S176 88 190 92" stroke={MID} strokeOpacity=".35" strokeWidth="2" fill="none" strokeLinecap="round" />
      <Dhow x={70} y={90} s={0.9} />
      <Dhow x={132} y={92} s={0.7} hull={MID} sail={LIGHT} />
      <path d="M96 66 q4 -6 8 0 q4 -6 8 0" stroke={CORAL} strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** رابط غير صالح أو صفحة مقفلة: منارة في الليل */
export function ArtLighthouse({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 200 120" className={className} aria-hidden>
      <path d="M100 36 L170 18 L170 54Z" fill={CORAL} opacity=".18" />
      <path d="M88 104 L94 46 H106 L112 104Z" fill={DEEP} />
      <path d="M91 74 H109 M89 90 H111" stroke={FOAM} strokeWidth="5" />
      <rect x="92" y="34" width="16" height="12" rx="2" fill={CORAL} />
      <path d="M90 34 L100 24 L110 34Z" fill={DEEP} />
      <path d="M40 104 C70 98 130 110 160 104" stroke={MID} strokeOpacity=".4" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** موجة رقيقة تفصل الأقسام بدل الخط المستقيم */
export function WaveRule({ className }: ArtProps) {
  return (
    <svg viewBox="0 0 120 8" preserveAspectRatio="none" className={className} aria-hidden>
      <path d="M0 4 q7.5 -4 15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
