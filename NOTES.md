# Measurements

Every number here was produced by a command in this session, not quoted. The scripts
that produced them are described so they can be re-run.

## Data

Yahoo Finance public chart API, `interval=5m&range=60d` for SPY, QQQ, AAPL, MSFT, NVDA
(4646 bars each), and `interval=1d&range=30y` for SPY (7554 daily bars). Regular
session only: bars outside 09:30-16:00 ET were dropped, which matters — the first pass
did not drop them and produced inflated losses that mixed in pre-market gaps.

## Intraday rules, 59 regular sessions (Oct-Dec 2026)

| rule | SPY | QQQ | AAPL | MSFT | NVDA |
|---|---|---|---|---|---|
| 4/48 EMA + 2 ATR stop | -26.6% | -38.9% | -36.2% | -28.4% | -42.6% |
| 4/96 EMA + 2.5 ATR stop | -20.0% | -29.9% | -18.7% | — | -28.5% |
| opening-range breakout | -1.9% | -1.1% | -5.2% | -10.0% | +1.7% |
| 48-bar reversion, 2 sigma | -3.7% | -3.0% | -3.0% | -4.4% | -4.8% |
| always long intraday | -22.3% | -25.0% | -23.0% | -34.4% | -47.9% |

Costs: 10 bps per side, round trip charged on every trade. Nothing here survives.

## Seasonality, SPY daily bars, 21 Decembers

| date | mean open→close | win rate | n |
|---|---|---|---|
| Dec 21 | +27.1 bps | 70% | 20 |
| **Dec 22** | **+13.6 bps** | **62%** | **21** |
| Dec 23 | +11.9 bps | 55% | 22 |

Dec 22 by year, last 12: 2009 +0.14, 2010 +0.24, 2011 +0.51, 2014 +0.35, 2015 +0.38,
2016 -0.10, 2017 -0.03, 2020 -0.26, 2021 +1.06, 2022 -0.61, 2023 -0.04, 2025 +0.13.

Kelly on 13/21 wins and payoff 1.126: **0.2807**. Used at 0.75x: **0.2105**.

## Why the fee probe exists

The crypto lane on the same venue charges about 10 bps a side and publishes it. The
stock lane publishes nothing, and every active rule above needs a round trip well under
20 bps to be worth running. Rather than assume, the bot measures it: one share bought
and sold at the open, cost read from the fills. If the measured round trip exceeds
6.8 bps (the point where 13.6 bps of edge fails a 2x test) the bot stays flat.

## Cross-check

`sd/ref.py` is an independent Python implementation of the phase window and the Kelly
size, written from the rules rather than ported. It agrees with the JavaScript on all
eight boundary cases (14:20 before, 14:31 and 14:35 and 14:45 in successive entry
slices, 16:00 hold, 20:29 hold, 20:31 exit, 21:10 after) and on Kelly to four decimals.
