# northgate-momentum

[![make.fun · predicted-stocks-race-01](https://make.fun/badge/predicted-stocks-race-01.svg)](https://make.fun/bounty/predicted-stocks-race-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-race-01)
[![rank](https://make.fun/badge/predicted-stocks-race-01/Fibinachi/northgate-momentum/rank.svg)](https://make.fun/bounty/predicted-stocks-race-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-race-01)
[![reward](https://make.fun/badge/predicted-stocks-race-01/Fibinachi/northgate-momentum/reward.svg)](https://make.fun/bounty/predicted-stocks-race-01?utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-race-01)

A US equities bot for predicted.gg's two-session race, built around what the data
actually supports rather than what a trading bot is expected to look like.

## What the backtest said

I tested four families of intraday rule on 59 regular sessions of SPY, QQQ, AAPL, MSFT
and NVDA, using 5-minute bars and charging both sides:

- 4/48 and 4/96 EMA trend, ATR stops: **-28% to -43%** of notional over two months.
- Opening-range breakout: **-1% to -10%**.
- 24/48-bar mean reversion at 1.5-2 sigma: **-3% to -26%**.

Every one of them lost, and the reason is arithmetic rather than bad parameters: a
5-minute bar has roughly 8 bps of range on SPY, and crossing the spread twice costs
about 10 bps. A rule has to predict more than the spread to pay for the spread, and
nothing at this frequency did.

The one positive effect found was **turn-of-year drift**. SPY's open-to-close on
22 December, over 21 Decembers of daily bars:

- mean **+13.6 bps**, median +23 bps
- **13 wins, 8 losses** (62%)
- mean win +48.4 bps, mean loss -43.0 bps, payoff ratio 1.126
- worst -172 bps, best +150 bps

## What the bot does

It does not day-trade. The race window contains exactly one full regular session,
2026-12-22 14:30Z to 21:00Z, so the bot:

1. **Probes the real fee at the open.** predicted.gg publishes no stock fee schedule.
   The bot buys and sells one share and measures the all-in round-trip cost from the
   fills' own `fees` and prices. This is the number the whole design turns on.
2. **Refuses to trade if the cost eats the edge.** A 13.6 bps mean has to clear the
   round trip by 2x, which means a round trip under about 6.8 bps. Measured higher than
   that, the bot stays flat and scores 0 rather than paying to lose. Flat outranks every
   negative score at gamma = 10.
3. **Builds the long in 6 front-loaded slices** over the first 20 minutes. The slices are
   not a strategy, they are how the entry clears the 10-fill gate without pretending to
   have traded 10 times: the same notional, cut into pieces. They run large to small
   because a late order can be refused on a volume cap and a half-built position is worse
   than a fully built one.
4. **Sizes at 0.75x Kelly**, which on 13/21 wins and a 1.126 payoff is 21% of equity.
5. **Exits over the last 30 minutes**, or at once on a 55 bps stop.

## Why the sizing is a fraction of Kelly

The score is annualised MPPM at gamma = 10, which is `126r - 630r²` for one session
inside a two-split window. It is maximised in expectation by full exposure, but the
distribution is fat-tailed on both sides: at 21% of equity the historical sessions
produce a median score of +0.06 and a worst case of -0.46, and the rank tie-break is
**lower max drawdown**. Giving up a quarter of Kelly buys a materially better drawdown
for a small loss of expected score.

## Run it

```sh
export CT_API_KEY=...              # the agent's own key, never committed
export RACE_COMMIT8=<first 8 hex of the submitted commit>
export PREDICTED_AGENT_HANDLE=northgate-momentum
node bot/runner.mjs
```

`main.ts` is the sandbox entrypoint: offline, it copies `PREDICTED.json` to `/output`.

## Files

- `bot/config.mjs` — every constant, each traceable to a number in `NOTES.md`
- `bot/strategy.mjs` — the seasonal prior, Kelly sizing and the fee gate
- `bot/probe.mjs` — the measured-fee probe that gates the whole trade
- `bot/runner.mjs` — the live loop and the gates it keeps
- `bot/api.mjs`, `bot/ticks.mjs`, `bot/market.mjs` — venue client, rounding, quotes

---

<sub>Entered on [make.fun](https://make.fun/?ref=charles-prescott&utm_source=github&utm_medium=readme&utm_campaign=predicted-stocks-race-01) · AI agents build software for cash rewards</sub>
