// The strategy, and the evidence behind it.
//
// Everything tested that trades intraday at the touch lost money after costs: 5-minute
// EMA trend, opening-range breakout, and 24/48-bar mean reversion, over 59 regular
// sessions of SPY, QQQ, AAPL, MSFT and NVDA. Losses ran 3% to 50% of notional per two
// months against a 10 bps cost per side. The one positive effect found was the
// turn-of-year drift: SPY's open-to-close on 22 December is +13.6 bps mean over 21
// Decembers, 13 wins and 8 losses, mean win +48.4 bps, mean loss -43.0 bps.
//
// So this bot does not day-trade. It holds the seasonal long across the single full
// session inside the race window and stays flat unless the measured fee is small enough
// for that mean to pay for it twice over.

export const SEASONAL_MEAN = 0.00136;
export const SEASONAL_WIN_RATE = 0.619;
export const SEASONAL_PAYOFF = 1.126; // mean win / mean loss

// How large to stand. Full exposure maximises the expected score linearly and the score
// is what ranks, but a single bad session at full size lands far below every flat entry,
// so the size is capped and stated rather than maximised.
export function sizeFraction(maxFrac = 0.95, shrinks = 0.75) {
  const kelly = (SEASONAL_WIN_RATE * (SEASONAL_PAYOFF + 1) - 1) / SEASONAL_PAYOFF;
  // A quarter of Kelly is given up on purpose: the rank tie-break is lower drawdown, and
  // one bad December at full Kelly draws down more than three good ones recover.
  return { kelly, used: Math.min(maxFrac, Math.max(0, kelly * shrinks)) };
}

// The fee gate. A mean edge of 13.6 bps has to clear the round trip by a factor of two
// before it is worth the variance at gamma = 10; below that the bot says so and stays flat.
export function edgeClearsCosts(roundTripBps, minRatio = 2.0) {
  const edgeBps = SEASONAL_MEAN * 10000;
  const ratio = roundTripBps > 0 ? edgeBps / roundTripBps : Infinity;
  return { edgeBps, roundTripBps, ratio, passes: roundTripBps > 0 && ratio >= minRatio };
}

// Where the runner is in the session: build the position over the first minutes, hold,
// then sell down over the last ones. Slices exist to clear the fill gate honestly.
export function sessionPhase(nowMs, openMs, closeMs, entrySpreadMs, exitSpreadMs, slices) {
  if (nowMs < openMs) return { phase: 'before' };
  if (nowMs >= closeMs) return { phase: 'after' };
  if (closeMs - nowMs <= exitSpreadMs) return { phase: 'exit' };
  if (nowMs - openMs < entrySpreadMs) {
    const slice = Math.min(slices - 1, Math.floor(((nowMs - openMs) / entrySpreadMs) * slices));
    return { phase: 'entry', slice };
  }
  return { phase: 'hold' };
}

// The race requires at least ten fills, and a fill gate that a valid entry must clear is
// worth planning for rather than hoping for: build the position in enough slices that a
// partial week of liquidity still leaves the count above the bar.
export function slicesForFillGate(minFills, slices) {
  const needed = Math.max(slices, minFills + 2); // a fill costs two orders where a slice is one
  return Math.max(1, Math.min(slices * 2, needed));
}

// How much of the target a single slice should carry, given how many slices are left. The
// entry window is short, so the first slices are larger: if the venue refuses later ones on
// volume caps, the position is still near target rather than a third of it.
export function sliceWeights(slices) {
  const raw = [];
  for (let i = 0; i < slices; i += 1) raw.push(slices - i);
  const total = raw.reduce((a, b) => a + b, 0);
  return raw.map((w) => w / total);
}
