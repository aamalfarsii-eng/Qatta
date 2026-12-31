/**
 * سطح ماء بسيط: صف أعمدة، كل عمود نابض يرجع لمستواه ويجرّ جيرانه معه.
 * حساب فقط بلا رسم، والرسم في components/visual/Tank.
 */
export interface Surface {
  y: Float32Array;
  v: Float32Array;
}

export const makeSurface = (n: number): Surface => ({ y: new Float32Array(n), v: new Float32Array(n) });

const PULL = 0.018;
const DAMP = 0.035;
const SPREAD = 0.16;

/** خطوة واحدة (1/60 ثانية) */
export function stepSurface({ y, v }: Surface): void {
  const n = y.length;
  for (let i = 0; i < n; i++) {
    const left = i > 0 ? y[i - 1] : y[i];
    const right = i < n - 1 ? y[i + 1] : y[i];
    v[i] += (left + right - 2 * y[i]) * SPREAD - y[i] * PULL;
    v[i] *= 1 - DAMP;
  }
  for (let i = 0; i < n; i++) y[i] += v[i];
}

/** دفعة عند موضع بين 0 و1. القوة بالبكسل */
export function splash({ y, v }: Surface, at: number, force: number, reach = 3): void {
  const c = Math.max(0, Math.min(1, at)) * (y.length - 1);
  for (let i = Math.max(0, Math.floor(c - reach * 2)); i <= Math.min(y.length - 1, Math.ceil(c + reach * 2)); i++) {
    const d = (i - c) / reach;
    v[i] += force * Math.exp(-d * d);
  }
}

/** هل بقي في السطح حركة تُرى؟ */
export function isStill({ y, v }: Surface): boolean {
  for (let i = 0; i < y.length; i++) if (Math.abs(y[i]) > 0.12 || Math.abs(v[i]) > 0.04) return false;
  return true;
}

/** ارتفاع الماء بقدر الباقي: يمتلئ في البداية وينزل مع الصرف، وعند التجاوز يبقى منه قاع أحمر */
export function remainLevel(spentPct: number, over = false): number {
  if (over) return 0.12;
  const spent = Number.isFinite(spentPct) ? spentPct : 0;
  return Math.max(0.1, Math.min(0.9, 1 - spent / 100));
}

/** ارتفاع الماء من نسبة الصرف: يبقى منه خط ظاهر ولو كانت صفرًا، ولا يغطي الأرقام ولو امتلأ */
export function waterLevel(pct: number, over = false, low = 0.08, high = 0.72): number {
  const k = over ? 1 : Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0)) / 100;
  return low + (high - low) * k;
}

/** مشهد الرأس: الباقي بين قاع يُرى فوق المربعات وسطح يترك فوقه مكانًا للقارب والقمر */
export function sceneLevel(spentPct: number, over = false): number {
  if (over) return 0.27;
  const spent = Math.max(0, Math.min(100, Number.isFinite(spentPct) ? spentPct : 0));
  return 0.27 + 0.15 * (1 - spent / 100);
}

/** رأس الحدث المفتوح: الباقي داخل شريط الماء تحت الأرقام، فلا يقطعها خط الموج */
export function headLevel(spentPct: number, over = false): number {
  return 0.12 + 0.2 * (over ? 0.15 : remainLevel(spentPct));
}
