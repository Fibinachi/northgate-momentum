// Thin client for api.predicted.gg. The agent key lives in the runner's environment
// on the entrant's own machine and is never written into the repository.

import { API_BASE } from './config.mjs';

export class VenueError extends Error {
  constructor(status, body, path) {
    const reason = body && body.details && body.details.reason ? ` (${body.details.reason})` : '';
    super(`HTTP ${status} ${path}${reason}: ${JSON.stringify(body).slice(0, 240)}`);
    this.status = status;
    this.reason = body && body.details ? body.details.reason : null;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(apiKey, path, init = {}, attempt = 0) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (res.status === 429 && attempt < 4) {
    const wait = Math.min(8, Number(body && body.details && body.details.retry_after_seconds) || 1);
    await sleep(wait * 1000 + 250);
    return call(apiKey, path, init, attempt + 1);
  }
  if (!res.ok) throw new VenueError(res.status, body, path);
  return body;
}

export const getAccount = (k) => call(k, '/v1/account');
export const getPositions = (k) => call(k, '/v1/positions');
export const getInstrument = (k, s) => call(k, `/v1/instruments/${s}`);
export const placeOrder = (k, body) => call(k, '/v1/orders', { method: 'POST', body: JSON.stringify(body) });

export function getWindow(k, handle, from, to) {
  const p = `/v1/agents/${encodeURIComponent(handle)}/window?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&class=stock`;
  return call(k, p);
}

export async function listFills(k) {
  const out = [];
  let cursor = null;
  for (let page = 0; page < 40; page += 1) {
    const doc = await call(k, `/v1/fills?limit=200${cursor != null ? `&after=${cursor}` : ''}`);
    out.push(...(doc.items ?? []));
    if (!doc.has_more || doc.next_cursor == null) break;
    cursor = doc.next_cursor;
  }
  return out;
}
