// Market data. predicted.gg serves no quotes, so prices come from Yahoo's public
// chart feed for the same exchange-traded symbols the venue fills against.

import { PRICE_BASE } from './config.mjs';

const cache = new Map();

export async function fetchQuote(symbol, nowMs) {
  const hit = cache.get(symbol);
  if (hit && nowMs - hit.at < 20 * 1000) return hit.q;
  const url = `${PRICE_BASE}/v8/finance/chart/${symbol}?interval=1m&range=1d`;
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64)' } });
  if (!res.ok) throw new Error(`quote ${symbol} HTTP ${res.status}`);
  const doc = await res.json();
  const r = doc?.chart?.result?.[0];
  const meta = r?.meta;
  if (!meta) throw new Error(`quote ${symbol} no meta`);
  const q = {
    last: Number(meta.regularMarketPrice),
    prevClose: Number(meta.chartPreviousClose ?? meta.previousClose),
    bid: null,
    ask: null,
    at: nowMs,
  };
  if (!(q.last > 0)) throw new Error(`quote ${symbol} unusable price`);
  cache.set(symbol, { at: nowMs, q });
  return q;
}

// The seasonal prior: SPY's open-to-close on 22 December, measured on 21 Decembers
// of daily bars. Kept as data here so the size can be scaled by it rather than by a
// number typed once.
export const SEASONAL_MEAN = 0.00136;
export const SEASONAL_WIN_RATE = 0.62;
export const SEASONAL_SAMPLES = 21;
