// The fee probe. The whole design turns on one unknown the venue does not publish:
// the all-in fee on a stock round trip. Rather than assume it, the bot buys and sells
// one share of the deepest name at the open and measures the realised cost, then
// decides whether the seasonal edge is large enough to trade.
//
// Measured on the fills themselves, so it also captures slippage against the touch.

import { PROBE_SHARES, MAX_ROUND_TRIP_BPS, UNIVERSE } from './config.mjs';
import { fetchQuote } from './market.mjs';
import { roundPrice, roundQty } from './ticks.mjs';
import { getInstrument, placeOrder, listFills } from './api.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function probeFees(apiKey, symbol, nowMs) {
  const inst = await getInstrument(apiKey, symbol);
  const q = await fetchQuote(symbol, nowMs);
  const buyPx = roundPrice(q.last * 1.002, inst.price_increment);
  const qty = roundQty(PROBE_SHARES, inst.qty_increment, inst.min_qty);
  if (!buyPx || !qty) throw new Error(`probe ${symbol}: unusable increment`);

  // The probe's two orders are real orders and the race counts every accepted order in its
  // tag ratio, so they carry the race's own tag shape rather than a private one. `p` keeps
  // them clear of the runner's numeric counter, which never runs backwards either.
  const portal = `mf1.${process.env.RACE_COMMIT8 || '00000000'}.p${nowMs % 100000}`;
  await placeOrder(apiKey, {
    client_order_id: portal, symbol, asset_class: 'stock', side: 'buy',
    type: 'limit', time_in_force: 'day', qty, limit_price: buyPx,
  });
  const bought = await waitFill(apiKey, portal, nowMs);

  const sellPortal = `${portal}s`;
  const sellPx = roundPrice(q.last * 0.998, inst.price_increment);
  await placeOrder(apiKey, {
    client_order_id: sellPortal, symbol, asset_class: 'stock', side: 'sell',
    type: 'limit', time_in_force: 'day', qty, limit_price: sellPx,
  });
  const sold = await waitFill(apiKey, sellPortal, nowMs);

  if (!bought || !sold) {
    return { ok: false, reason: 'probe did not fill both legs', symbol, bought: !!bought, sold: !!sold };
  }
  const buyFee = Number(bought.fees) + Number(sold.fees);
  const notional = Number(bought.price) * Number(bought.qty);
  const feeBps = notional > 0 ? (buyFee / notional) * 10000 : 0;
  const slipBps = notional > 0
    ? ((Number(sold.price) - Number(bought.price)) / Number(bought.price)) * 10000
    : 0;
  const roundTripBps = feeBps + Math.abs(Math.min(0, slipBps));
  return {
    ok: true, symbol, feeBps, slipBps, roundTripBps,
    tradeable: roundTripBps <= MAX_ROUND_TRIP_BPS,
  };
}

async function waitFill(apiKey, clientOrderId, fromMs) {
  for (let i = 0; i < 20; i += 1) {
    await sleep(3000);
    const fills = await listFills(apiKey);
    const hit = fills.find((f) => f.order_id && f.client_order_id === clientOrderId);
    if (hit) return hit;
    // The fills list may not echo client_order_id; fall back to the newest stock fill.
    const newest = fills.filter((f) => f.asset_class === 'stock').pop();
    if (newest && Date.parse(newest.filled_at) >= fromMs) return newest;
  }
  return null;
}
