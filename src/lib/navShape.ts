/**
 * شكل الشريط السفلي الزجاجي: كبسولة، وحافتها العليا تنحني لتحت حول الكرة الطافية.
 * نحسب الارتفاع لكل نقطة ونأخذ الأعمق بين زاوية الكبسولة والانحناءة، فلا يتكسر الشكل
 * حتى لو كان التبويب الفعّال أول الشريط أو آخره.
 */
export const NAV_H = 64;
const RADIUS = 28;
const NOTCH_HALF = 45;
const NOTCH_DEPTH = 29;
const STEP = 2;

/** أكبر القيمتين مع التقاء ناعم، والنعومة تختفي مع أصغرهما فلا يطلع درج في الحافة */
const smoothMax = (a: number, b: number) => {
  const k = Math.min(7, a, b);
  if (k <= 0) return Math.max(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + (h * h * k) / 4;
};

/** عمق الحافة العليا عند x (صفر = أعلى الشريط) */
export function navEdgeY(x: number, width: number, center: number, open = 1): number {
  const fromSide = Math.min(x, width - x);
  const corner = fromSide >= RADIUS ? 0 : RADIUS - Math.sqrt(Math.max(0, RADIUS ** 2 - (RADIUS - fromSide) ** 2));
  const t = Math.abs(x - center) / NOTCH_HALF;
  const notch = t >= 1 ? 0 : ((1 + Math.cos(Math.PI * t)) / 2) * NOTCH_DEPTH * open;
  return smoothMax(corner, notch);
}

/** مسار SVG مغلق للشريط. open من 0 (بلا انحناءة) إلى 1 */
export function navPath(width: number, center: number, open = 1): string {
  const pts: string[] = [];
  const at = (x: number) => `${x.toFixed(1)} ${navEdgeY(x, width, center, open).toFixed(2)}`;
  // الطرفان شبه عموديين، فنقاطهما أكثف حتى تبقى الزاوية مستديرة
  const ends = [0, 0.2, 0.6, 1.2];
  ends.forEach((x) => pts.push(at(x)));
  for (let x = STEP; x < width - 1.2; x += STEP) pts.push(at(x));
  [...ends].reverse().forEach((x) => pts.push(at(width - x)));
  const r = RADIUS;
  return `M${pts.join("L")}V${NAV_H - r}A${r} ${r} 0 0 1 ${(width - r).toFixed(1)} ${NAV_H}H${r}A${r} ${r} 0 0 1 0 ${NAV_H - r}Z`;
}
