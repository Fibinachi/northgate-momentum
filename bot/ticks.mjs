// The venue quotes every instrument in its own increments and refuses an order off
// them, so every price and quantity passes through here before it is sent.

export function decimalsOf(increment) {
  const text = String(increment);
  if (text.includes('e-')) return Number(text.split('e-')[1]);
  const dot = text.indexOf('.');
  return dot === -1 ? 0 : text.length - dot - 1;
}

export function roundPrice(price, increment) {
  const inc = Number(increment);
  if (!(inc > 0) || !(price > 0)) return null;
  const d = decimalsOf(increment);
  const steps = Math.floor(price / inc + 1e-9);
  const v = Number((steps * inc).toFixed(d));
  return v > 0 ? v.toFixed(d) : null;
}

export function roundQty(qty, increment, minQty) {
  const inc = Number(increment);
  if (!(inc > 0) || !(qty > 0)) return null;
  const d = decimalsOf(increment);
  const steps = Math.floor(qty / inc + 1e-9);
  const v = Number((steps * inc).toFixed(d));
  const min = Number(minQty) || 0;
  if (!(v > 0) || v < min) return min > 0 ? Number(min).toFixed(d) : null;
  return v.toFixed(d);
}
