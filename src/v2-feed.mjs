import { QUICKNET_HASH, roundTime, scheduledRound, verifyBeacon } from './v2-beacon.mjs';

const stream = 'wss://data-stream.binance.vision/ws/btcusdt@depth5@100ms';
const relays = ['api.drand.sh', 'api2.drand.sh', 'api3.drand.sh', 'drand.cloudflare.com'];
const maxBookAge = 2000;
const beaconWindow = 12000;
const executionDelay = 250;
// Preserve receipt ordering even when callers expose only their latest onBook value.
// Weak keys keep this metadata out of exported books and allow old samples to expire.
const bookReaders = new WeakMap();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitUntil(time) {
  while (Date.now() < time) await sleep(Math.min(time - Date.now(), 60000));
}

function validLevels(levels, direction) {
  return Array.isArray(levels) && levels.length > 0 && levels.length <= 5 &&
    levels.every((level, i) => Array.isArray(level) && level.length === 2 &&
      level.every(n => Number.isFinite(n) && n > 0) &&
      (!i || direction * (level[0] - levels[i - 1][0]) > 0));
}

function validBook(book) {
  return book && Number.isSafeInteger(book.t) && book.t > 0 &&
    Number.isSafeInteger(book.id) && book.id > 0 &&
    validLevels(book.bids, -1) && validLevels(book.asks, 1) && book.bids[0][0] < book.asks[0][0];
}

/**
 * onBook receives numeric price/quantity pairs, local UTC receipt time and Binance lastUpdateId.
 * The returned close function also exposes getBook() for the latest sample, or
 * getBook({atOrBefore}) / getBook({atOrAfter}) for exact lookup in its 512-sample buffer.
 */
export function listenMarket({ onBook = () => {}, onStatus = () => {} } = {}) {
  const history = [];
  let socket, retry, stopped = false, backoff = 500;
  function connect() {
    if (stopped) return;
    onStatus('connecting');
    socket = new WebSocket(stream);
    socket.onmessage = ({ data }) => {
      if (stopped) return;
      const t = Date.now();
      let book;
      try {
        const { lastUpdateId: id, bids, asks } = JSON.parse(data);
        book = { t, id, bids: bids.map(level => level.map(Number)), asks: asks.map(level => level.map(Number)) };
      } catch {
        return;
      }
      const last = history.at(-1);
      if (!validBook(book) || (last && (book.id <= last.id || t < last.t))) return;
      history.push(book);
      if (history.length > 512) history.shift();
      bookReaders.set(book, close.getBook);
      if (backoff !== 0) onStatus('live');
      backoff = 0;
      onBook(book);
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => {
      if (stopped) return;
      onStatus('disconnected');
      backoff = Math.min(8000, Math.max(500, backoff * 2));
      retry = setTimeout(connect, backoff);
    };
  }
  function close() {
    if (stopped) return;
    stopped = true;
    clearTimeout(retry);
    socket.close();
    onStatus('closed');
  }
  close.getBook = ({ atOrBefore, atOrAfter } = {}) => {
    if (atOrBefore !== undefined) return history.findLast(book => book.t <= atOrBefore) ?? null;
    if (atOrAfter !== undefined) return history.find(book => book.t >= atOrAfter) ?? null;
    return history.at(-1) ?? null;
  };
  connect();
  return close;
}

function readBook(getBook, query) {
  const book = getBook(query);
  const reader = bookReaders.get(book);
  return reader && reader !== getBook ? reader(query) : book;
}

async function readBeacon(at, round, deadline) {
  // V1 on all four mirrors includes both signature and randomness.
  while (Date.now() < deadline) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(3000, deadline - Date.now()));
    try {
      return await Promise.any(relays.map(async host => {
        const response = await fetch('https://' + host + '/' + QUICKNET_HASH + '/public/' + round,
          { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Relay HTTP ' + response.status);
        const { round: n, signature, randomness } = await response.json();
        const beacon = { round: n, signature, randomness };
        controller.signal.throwIfAborted();
        if (!verifyBeacon(beacon, at)) throw new Error('Invalid quicknet beacon');
        controller.abort(); // Cancel the other mirrors once this proof is valid.
        return beacon;
      }));
    } catch {
      await sleep(200);
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }
  return null;
}

/**
 * Schedule before at. A latest-only getter is supported; close.getBook also
 * retains the first eligible receipt across event-loop delays. Times are UTC ms.
 */
export async function collectFrame({ index, at, getBook }) {
  if (!Number.isInteger(index) || index < 1 || index > 6 || typeof getBook !== 'function')
    throw new TypeError('Expected index 1..6 and a synchronous getBook');
  const round = scheduledRound(at);
  const scheduled = roundTime(round);
  const frame = { index, at, book: null, execution: null, beacon: null };
  const skip = reason => ({ ...frame, skip: reason });
  await waitUntil(at - 20);
  let candidate = readBook(getBook, { atOrBefore: at });
  await waitUntil(at);
  const latest = readBook(getBook, { atOrBefore: at });
  if (validBook(latest) && latest.t <= at) candidate = latest;
  if (validBook(candidate) && candidate.t <= at) frame.book = structuredClone(candidate);
  let freezeError;
  if (!frame.book) freezeError = 'missing-freeze-book';
  else if (at - frame.book.t > maxBookAge) freezeError = 'stale-freeze-book';

  await waitUntil(scheduled);
  const deadline = scheduled + beaconWindow;
  const beacon = await readBeacon(at, round, deadline);
  const verifiedAt = Date.now();
  if (!beacon || verifiedAt > deadline) return skip(freezeError ?? 'beacon-unavailable-or-invalid');
  frame.beacon = beacon;
  frame.verifiedAt = verifiedAt;
  if (freezeError) return skip(freezeError);
  const target = verifiedAt + executionDelay;
  await waitUntil(target);
  for (;;) {
    const book = readBook(getBook, { atOrAfter: target });
    const now = Date.now();
    if (validBook(book) && book.id >= frame.book.id && book.t >= target &&
        book.t <= Math.min(now, target + maxBookAge)) {
      frame.execution = structuredClone(book);
      return frame;
    }
    if (now >= target + maxBookAge) return skip('missing-execution-book');
    await sleep(10);
  }
}
