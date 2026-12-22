// The live race loop. Runs on the entrant's own machine, outside the grader's sandbox,
// and keeps a small state file so a restart does not lose the order counter or whether
// the position is already built.
//
// Order of what the race actually grades:
//   1. Stay valid: window_fills >= 10 and tagged share >= 0.80. An invalid entry ranks
//      below every valid one however good its return.
//   2. Do not trade when the measured cost exceeds the edge. Flat scores zero, which
//      beats a negative score.
//   3. Take the seasonal long, once, across the session.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  UNIVERSE, POLL_MS, WINDOW_FROM, WINDOW_TO, SESSION_OPEN_UTC, SESSION_CLOSE_UTC,
  ENTRY_SPREAD_MS, EXIT_SPREAD_MS, SLICES, MAX_POSITION_FRAC, STOP_LOSS_FRAC,
  MIN_WINDOW_FILLS, TAGGED_TARGET, MAX_ROUND_TRIP_BPS, EXIT_SLICES, EXIT_SLICE_GAP_MS,
} from './config.mjs';
import { fetchQuote } from './market.mjs';
import { sizeFraction, edgeClearsCosts, sessionPhase, sliceWeights } from './strategy.mjs';
import { roundPrice, roundQty } from './ticks.mjs';
import { getAccount, getPositions, getInstrument, placeOrder, getWindow, listFills, VenueError } from './api.mjs';
import { probeFees } from './probe.mjs';

const STATE_PATH = process.env.BOT_STATE_PATH || './bot-state.json';
const ONCE = process.env.ONCE === '1';
const DRY = process.env.DRY_RUN === '1';
const HANDLE = process.env.PREDICTED_AGENT_HANDLE || '';
const TAG = (process.env.RACE_COMMIT8 || '').toLowerCase();
const KEY = process.env.CT_API_KEY || '';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...p) => console.log(new Date().toISOString(), ...p);

function freshState() {
  return { seq: 0, phase: 'new', symbol: null, fee: null, slicesDone: 0, exitSlices: 0, entryPx: null, qty: '0', halted: false, fills: 0 };
}
function loadState() {
  if (!existsSync(STATE_PATH)) return freshState();
  try { return { ...freshState(), ...JSON.parse(readFileSync(STATE_PATH, 'utf8')) }; } catch { return freshState(); }
}
function saveState(s) {
  mkdirSync(dirname(STATE_PATH), { recursive: true });
  writeFileSync(STATE_PATH, `${JSON.stringify(s, null, 2)}\n`, 'utf8');
}
function nextId(state) {
  state.seq += 1;
  return `mf1.${TAG}.${state.seq}`;
}

async function gates() {
  if (!HANDLE) return null;
  try {
    const doc = await getWindow(KEY, HANDLE, WINDOW_FROM, WINDOW_TO);
    return { ...doc.gates, mppm: doc.summary ? Number(doc.summary.mppm_gamma10) : null };
  } catch (err) {
    log('window-failed', err.message);
    return null;
  }
}

async function positions() {
  const doc = await getPositions(KEY);
  const m = new Map();
  for (const p of doc.items ?? []) {
    const q = Number(p.qty);
    if (Number.isFinite(q) && q !== 0) m.set(p.symbol, { qty: q, mark: Number(p.mark_price), avg: Number(p.avg_cost) });
  }
  return m;
}

// Buy `notional` of `symbol` as one marketable limit a few bps through the touch.
async function buySlice(state, symbol, notional, px, inst) {
  const qty = roundQty(notional / px, inst.qty_increment, inst.min_qty);
  const limit = roundPrice(px * 1.0015, inst.price_increment);
  if (!qty || !limit) { log('skip-buy', symbol, 'increment'); return false; }
  const id = nextId(state);
  if (DRY) { log('dry-buy', symbol, qty, limit, id); return true; }
  try {
    await placeOrder(KEY, { client_order_id: id, symbol, asset_class: 'stock', side: 'buy', type: 'limit', time_in_force: 'day', qty, limit_price: limit });
    log('order buy', symbol, qty, '@', limit, 'id', id, '-> accepted');
    return true;
  } catch (err) {
    log('order-failed buy', symbol, err.message);
    return false;
  }
}

async function sellAll(state, symbol, px, inst, positionsMap) {
  const p = positionsMap.get(symbol);
  if (!p || !(p.qty > 0)) return true;
  const qty = roundQty(p.qty, inst.qty_increment, inst.min_qty);
  const limit = roundPrice(px * 0.9985, inst.price_increment);
  if (!qty || !limit) return false;
  const id = nextId(state);
  if (DRY) { log('dry-sell', symbol, qty, limit, id); return true; }
  try {
    await placeOrder(KEY, { client_order_id: id, symbol, asset_class: 'stock', side: 'sell', type: 'limit', time_in_force: 'day', qty, limit_price: limit });
    log('order sell', symbol, qty, '@', limit, 'id', id, '-> accepted');
    return true;
  } catch (err) {
    log('order-failed sell', symbol, err.message);
    return false;
  }
}

// Sell a fraction of the held position, tagged like every other race order.
async function sellPart(state, symbol, qtyFraction, px, inst) {
  const qty = roundQty(qtyFraction, inst.qty_increment, inst.min_qty);
  const limit = roundPrice(px * 0.9975, inst.price_increment);
  if (!qty || !limit) { log('skip-sell', symbol, 'increment'); return false; }
  const id = nextId(state);
  if (DRY) { log('dry-sell-part', symbol, qty, limit, id); return true; }
  try {
    await placeOrder(KEY, { client_order_id: id, symbol, asset_class: 'stock', side: 'sell', type: 'limit', time_in_force: 'day', qty, limit_price: limit });
    log('order sell', symbol, qty, '@', limit, 'id', id, '-> accepted');
    return true;
  } catch (err) {
    log('order-failed sell', symbol, err.message);
    return false;
  }
}

async function main() {
  if (!KEY) { log('no CT_API_KEY'); process.exit(1); }
  if (!TAG || !/^[0-9a-f]{8}$/.test(TAG)) { log('RACE_COMMIT8 missing or not 8 hex chars'); process.exit(1); }
  const state = loadState();
  log('start', { tag: TAG, handle: HANDLE, phase: state.phase, dry: DRY });

  const acct = await getAccount(KEY);
  const equity = Number(acct.equity);
  const now = Date.now();
  const plan = sessionPhase(now, SESSION_OPEN_UTC, SESSION_CLOSE_UTC, ENTRY_SPREAD_MS, EXIT_SPREAD_MS, SLICES);
  log('tick', { equity: equity.toFixed(2), phase: plan.phase, slice: plan.slice, slot: state.phase });

  // Before the session: prove out the fee, once. That measurement decides the entry.
  if (plan.phase === 'before' && state.phase === 'new') {
    log('waiting for the session open before probing the fee');
  }
  if (plan.phase !== 'before' && state.phase === 'new') {
    const symbol = UNIVERSE[0];
    try {
      const probe = await probeFees(KEY, symbol, now);
      log('probe', probe);
      state.phase = 'probed';
      state.symbol = symbol;
      state.fee = probe;
      // Two gates, both stated rather than implied: the probe's own threshold, and the
      // strategy's requirement that the edge clear the measured cost by a factor of two.
      const edge = probe.ok ? edgeClearsCosts(probe.roundTripBps, 2.0) : null;
      if (edge) state.edge = edge;
      if (!probe.ok || !probe.tradeable || !edge.passes) {
        log('FLAT: the measured round trip does not clear the edge', { probe, edge });
        state.phase = 'flat';
      }
      saveState(state);
    } catch (err) {
      log('probe-failed', err.message, '- staying flat until it can be measured');
      state.phase = 'probe-failed';
      saveState(state);
    }
  }

  if (state.phase === 'flat') {
    log('staying flat by design: cost > edge');
    if (!ONCE) setTimeout(main, POLL_MS);
    return;
  }

  const symbol = state.symbol || UNIVERSE[0];
  const inst = await getInstrument(KEY, symbol).catch(() => null);
  if (!inst) { log('no instrument', symbol); if (!ONCE) setTimeout(main, POLL_MS); return; }

  const q = await fetchQuote(symbol, now);
  const pos = await positions();
  const g = await gates();

  // The exit leg: sell down over the last stretch of the session, and always on the stop.
  const held = pos.get(symbol);
  const stopHit = held && state.entryPx && q.last < state.entryPx * (1 - STOP_LOSS_FRAC);

  if (held && (plan.phase === 'exit' || plan.phase === 'after' || stopHit)) {
    // The race gates on window_fills >= 10 and one all-in sell is a single fill. Sell the
    // position in EXIT_SLICES pieces so the gate is cleared honestly and the exit averages
    // over a few prints instead of taking one touch.
    const want = stopHit ? state.exitSlices + 3 : state.exitSlices + 1;
    let ok = true;
    while (ok && state.exitSlices < EXIT_SLICES) {
      const p2 = await positions().catch(() => pos);
      const cur = p2.get(symbol);
      if (!cur || !(cur.qty > 0)) { ok = true; break; }
      const left = EXIT_SLICES - state.exitSlices;
      const part = {
        qty: cur.qty / left,
        mark: cur.mark,
      };
      ok = await sellPart(state, symbol, part.qty, q.last, inst);
      if (!ok) break;
      state.exitSlices += 1;
      saveState(state);
      const still = await positions().catch(() => null);
      const leftQty = still && still.get(symbol) ? still.get(symbol).qty : 0;
      if (!(leftQty > 0)) break;
      if (state.exitSlices < EXIT_SLICES && !stopHit) await sleep(EXIT_SLICE_GAP_MS);
      if (state.exitSlices >= EXIT_SLICES) break;
      void want;
    }
    log(ok ? 'exit sent' : 'exit failed', { stopHit, phase: plan.phase, last: q.last, slices: state.exitSlices });
    state.phase = ok ? 'done' : 'exit-pending';
    saveState(state);
  } else if (state.phase === 'probed' && plan.phase === 'entry') {
    const size = sizeFraction(MAX_POSITION_FRAC);
    const target = equity * size.used;
    // Front-loaded slices: the entry window is 20 minutes, and a later order refused on a
    // volume cap must not leave the position a fraction of its target.
    const weights = sliceWeights(SLICES);
    const want = plan.slice + 1;
    while (state.slicesDone < want && state.slicesDone < SLICES) {
      const sliceNotional = target * weights[state.slicesDone];
      const ok = await buySlice(state, symbol, sliceNotional, q.last, inst);
      if (!ok) break;
      state.slicesDone += 1;
      state.entryPx = state.entryPx ?? q.last;
      saveState(state);
      await sleep(1200);
    }
    log('entry', { size: size.used.toFixed(3), target: target.toFixed(0), slicesDone: state.slicesDone });
  }

  if (g) log('gates', { fills: g.window_fills, tagged: g.tagged_orders, accepted: g.orders_accepted, mppm: g.mppm, minFills: MIN_WINDOW_FILLS, tagTarget: TAGGED_TARGET });

  if (!ONCE) setTimeout(main, POLL_MS);
}

main().catch((err) => {
  log('fatal', err && err.message ? err.message : String(err));
  process.exit(1);
});
