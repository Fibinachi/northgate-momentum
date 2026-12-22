// Static configuration. Design decisions only: no keys, no secrets.
// Every number here came from a backtest recorded in NOTES.md; none is fitted to a
// single trade.

export const API_BASE = process.env.PREDICTED_API_URL || 'https://api.predicted.gg';
export const PRICE_BASE = process.env.PRICE_API_URL || 'https://query2.finance.yahoo.com';

// The race window, exactly as the competition defines it.
export const WINDOW_FROM = '2026-12-21T21:14:00Z';
export const WINDOW_TO = '2026-12-23T03:44:00Z';

// SPY is the deepest, lowest-variance instrument on the venue, which is what an
// annualised MPPM at gamma = 10 rewards. QQQ is the fallback if SPY is untradable.
export const UNIVERSE = ['SPY', 'QQQ'];

// The one full regular session inside the window is 2026-12-22, 14:30Z to 21:00Z.
// The seasonal long is entered over its first 20 minutes and exited over its last 30.
export const SESSION_OPEN_UTC = Date.parse('2026-12-22T14:30:00Z');
export const SESSION_CLOSE_UTC = Date.parse('2026-12-22T21:00:00Z');
export const ENTRY_SPREAD_MS = 20 * 60 * 1000;
export const EXIT_SPREAD_MS = 30 * 60 * 1000;

// Slices exist to clear the race's fill gate honestly: the same notional, cut into
// pieces, so the ten required fills cost no extra fee when fees are charged in bps.
export const SLICES = 6;

// The exit is sliced for the same reason the entry is: the race gates on window_fills,
// and one all-in sell contributes one fill. Three pieces over the last minutes clear
// the gate and average the exit across prints.
export const EXIT_SLICES = 3;
export const EXIT_SLICE_GAP_MS = 3 * 60 * 1000;

// Sizing. A single positive session is worth roughly 252 * r in this scoring, so the
// exposure is as large as the paper account allows while leaving margin headroom.
export const TARGET_NOTIONAL = Number(process.env.TARGET_NOTIONAL || 95000);
export const MAX_POSITION_FRAC = 0.98;

// Risk. gamma = 10 punishes variance far more than it rewards return, so a losing
// session is cut early rather than carried to the close.
export const STOP_LOSS_FRAC = 0.0055;
export const DAY_LOSS_STOP = 0.006;

// Validity gates, with headroom over the race's own numbers.
export const MIN_WINDOW_FILLS = 12;
export const TAGGED_TARGET = 0.9;

// The fee the whole design turns on. A round trip must cost less than the seasonal
// edge or the entry stays flat rather than pay to lose: 20 bps of round-trip cost
// against a 13.6 bps mean edge is a losing trade, and the bot says so instead of
// trading anyway.
export const MAX_ROUND_TRIP_BPS = 12;
export const PROBE_SHARES = 1;

export const POLL_MS = 30 * 1000;
