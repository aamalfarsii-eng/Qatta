// آخر أسعار صرف ناجحة، لاستخدامها عند انقطاع الاتصال (مرحلة العملات).
export const FX_CACHE_KEY = "qatta-fx-cache";
const MAX_PAIRS = 40;

export type FxEntry = { rate: number; date: string; at: number };
export type FxCache = Record<string, FxEntry>;

export function parseFxCache(raw: string | null): FxCache {
  try {
    const o = JSON.parse(raw || "{}") as Record<string, Partial<FxEntry>>;
    const out: FxCache = {};
    for (const [k, v] of Object.entries(o)) {
      if (/^[A-Z]{3}[A-Z]{3}$/.test(k) && v && Number.isFinite(v.rate) && (v.rate as number) > 0) out[k] = { rate: Number(v.rate), date: String(v.date ?? ""), at: Number(v.at) || 0 };
    }
    return out;
  } catch {
    return {};
  }
}

/** يحفظ السعر ويُبقي أحدث 40 زوجًا فقط */
export function rememberRate(cache: FxCache, pair: string, rate: number, date: string, now = Date.now()): FxCache {
  if (!/^[A-Z]{6}$/.test(pair) || !(rate > 0)) return cache;
  const next = { ...cache, [pair]: { rate, date, at: now } };
  const keys = Object.keys(next).sort((a, b) => next[b].at - next[a].at);
  return Object.fromEntries(keys.slice(0, MAX_PAIRS).map((k) => [k, next[k]]));
}

/** سعر محفوظ للزوج، أو مقلوب الزوج المعاكس */
export function cachedRate(cache: FxCache, from: string, to: string): FxEntry | null {
  const direct = cache[from + to];
  if (direct) return direct;
  const inverse = cache[to + from];
  return inverse ? { ...inverse, rate: Number((1 / inverse.rate).toFixed(8)) } : null;
}
