import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { verifyBeacon } from '../src/v2-beacon.mjs';
import { collectFrame, listenMarket } from '../src/v2-feed.mjs';

// Public quicknet round 42, independently served by the four official relays.
const vector = {
  round: 42,
  signature: '95a9f9f5b231b7714de1553105d8ffdf3dcda24cfdb1e689319bccf79a9c8ce430a91b811fbfaf763900bc998b5d686a',
  randomness: '8ada64bae5c6c0f5540a6a13af56e663240edfbd2c76ac6a8f27671eb7259ce3',
};
const at = 1692803490000 - 1;

test('quicknet accepts the signed round strictly after freeze and rejects substitutions', () => {
  assert.equal(verifyBeacon(vector, at), true);
  assert.equal(verifyBeacon(vector, at + 1), false);
  assert.equal(verifyBeacon({ ...vector, randomness: '0'.repeat(64) }, at), false);
  assert.equal(verifyBeacon({ ...vector, round: 43 }, at + 3000), false);
  assert.equal(verifyBeacon(null, at), false);
});

test('freeze rejects an unavailable, future or stale book', async () => {
  const book = { t: at, id: 100, bids: [[5, 1]], asks: [[6, 1]] };
  for (const [input, skip] of [[null, 'missing-freeze-book'],
    [{ ...book, t: at + 1 }, 'missing-freeze-book'], [{ ...book, t: at - 2001 }, 'stale-freeze-book']]) {
    const frame = await collectFrame({ index: 1, at, getBook: () => input });
    assert.equal(frame.skip, skip);
    assert.equal(frame.execution, null);
    assert.deepEqual(frame.book, skip === 'missing-freeze-book' ? null : input);
  }
});

test('a latest-only live getter preserves the last pre-freeze and first eligible execution in bursts', async t => {
  // Deliver several WS messages before the polling task runs. Use the genuine
  // round-42 vector and a controlled UTC clock; no network access in unit tests.
  let socket, latest, now = at + 2;
  t.mock.method(Date, 'now', () => now);
  class Socket {
    constructor() { socket = this; }
    close() {}
  }
  const original = globalThis.WebSocket;
  globalThis.WebSocket = Socket;
  t.after(() => { globalThis.WebSocket = original; });
  const close = listenMarket({ onBook: book => { latest = book; } });
  t.after(close);
  function quote(id, timestamp) {
    now = timestamp;
    socket.onmessage({ data: JSON.stringify({ lastUpdateId: id, bids: [['5', '1']], asks: [['6', '1']] }) });
  }
  quote(1, at - 5);
  quote(2, at + 2);
  t.mock.method(globalThis, 'fetch', async url => {
    if (!url.includes('api2.drand.sh')) throw new Error('relay down');
    return { ok: true, json: async () => vector };
  });
  const framePromise = collectFrame({ index: 6, at, getBook: () => latest });
  await new Promise(resolve => setImmediate(resolve));
  quote(3, at + 251); // Verified at at+2; one ms too early.
  quote(4, at + 252);
  quote(5, at + 253);
  const frame = await framePromise;
  assert.equal(frame.skip, undefined);
  assert.equal(frame.book.id, 1);
  assert.equal(frame.execution.id, 4);
  assert.equal(frame.execution.t, frame.verifiedAt + 250);
  assert.deepEqual(frame.beacon, vector);
});

test('terminal liquidation retains its verified beacon even when the freeze book is missing', async t => {
  t.mock.method(Date, 'now', () => at + 1);
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => vector }));
  const frame = await collectFrame({ index: 6, at, getBook: () => null });
  assert.deepEqual(frame.beacon, vector);
  assert.equal(frame.skip, 'missing-freeze-book');
  assert.equal(frame.execution, null);
});

test('an invalid response from every relay cannot create a die or execution', async t => {
  let now = at + 1;
  t.mock.method(Date, 'now', () => now);
  const hosts = new Set();
  t.mock.method(globalThis, 'fetch', async url => {
    hosts.add(new URL(url).hostname);
    now = at + 13000;
    return { ok: true, json: async () => ({ ...vector, randomness: '0'.repeat(64) }) };
  });
  const frame = await collectFrame({ index: 1, at,
    getBook: () => ({ id: 1, t: at, bids: [[5, 1]], asks: [[6, 1]] }) });
  assert.equal(hosts.size, 4);
  assert.equal(frame.skip, 'beacon-unavailable-or-invalid');
  assert.equal(frame.beacon, null);
  assert.equal(frame.execution, null);
});

test('the six-round recording can be replayed offline with its original timing and proofs', async () => {
  const tape = JSON.parse(await readFile(new URL('../src/v2-recording.json', import.meta.url), 'utf8'));
  assert.equal(tape.frames.length, 6);
  assert.equal(tape.start, tape.frames[0].at);
  assert.ok(tape.chart.length >= 120);
  assert.ok(tape.chart.at(-1)[0] - tape.chart[0][0] >= 180000);
  for (const [i, [time, price]] of tape.chart.entries()) {
    assert.ok(Number.isSafeInteger(time) && Number.isFinite(price) && price > 0);
    if (i) assert.ok(time > tape.chart[i - 1][0]);
  }
  for (const [i, f] of tape.frames.entries()) {
    assert.equal(f.index, i + 1);
    assert.equal(f.at, tape.start + i * 30000);
    if (f.book) assert.ok(f.book.t <= f.at);
    if (f.beacon) {
      assert.ok(verifyBeacon(f.beacon, f.at));
      assert.ok(f.verifiedAt >= 1692803367000 + (f.beacon.round - 1) * 3000);
    }
    if (f.skip) {
      assert.equal(f.execution, null);
      continue;
    }
    assert.ok(f.beacon && f.book && f.execution);
    assert.ok(f.at - f.book.t <= 2000 && f.execution.id >= f.book.id);
    assert.ok(f.execution.t >= f.verifiedAt + 250 && f.execution.t <= f.verifiedAt + 2250);
    for (const b of [f.book, f.execution]) {
      assert.equal(b.bids.length, 5);
      assert.equal(b.asks.length, 5);
      assert.ok(b.bids[0][0] < b.asks[0][0]);
      for (const side of [b.bids, b.asks]) {
        for (const [price, qty] of side) assert.ok(Number.isFinite(price) && price > 0 && Number.isFinite(qty) && qty > 0);
      }
    }
  }
});
