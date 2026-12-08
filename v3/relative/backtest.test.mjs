import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate, sourceData} from './backtest.mjs';

const hour = 3600000;
const start = 0;
const end = 10 * hour;
const filters = [[], [
  {filterType: 'LOT_SIZE', minQty: '0.1', stepSize: '0.1'},
  {filterType: 'MIN_NOTIONAL', notional: '5'}
]];

function bars(values) {
  return values.map(([t, price]) => [t, price, price, price, price, price]);
}

test('relative-value simulator returns the public report seam with a completed pair', () => {
  const times = Array.from({length: 10}, (_, i) => i * hour);
  const a = {symbol: 'A', bars: bars(times.map((t, i) => [t, i === 3 ? 20 : 10])), funding: [], filters};
  const b = {symbol: 'B', bars: bars(times.map((t) => [t, 10])), funding: [], filters};
  const pair = sourceData(a, b, start, end);
  const result = simulate(pair, start, end, {window: 2, entry: 0.8, exit: 0.1, maxHours: 3}, 'test', 'test');

  assert.equal(result.capital, 40);
  assert.equal(result.points.length, 10);
  assert.ok(result.roundTrips >= 1);
  assert.ok(result.points.every((point) => Number.isFinite(point.nav)));
  assert.deepEqual(Object.keys(result.points[0]).sort(), ['action', 'basis', 'fees', 'hold', 'income', 'nav', 'reason', 'roundTrips', 'slip', 't']);
});
