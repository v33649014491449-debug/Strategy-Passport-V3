import test from 'node:test';
import assert from 'node:assert/strict';
import report from './report.json' with {type: 'json'};

const periodKeys = ['train', 'sep-oct', 'november', 'last7d', 'full', 'month-06', 'month-07', 'month-08'];
const pointKeys = ['action', 'basis', 'fees', 'hold', 'income', 'nav', 'reason', 'roundTrips', 'slip', 't'];

test('generated report contains the requested period and point schema', () => {
  assert.equal(report.schema, 'relative-value-v1');
  assert.equal(report.selection.candidates.length, 3);
  assert.equal(report.selectedPreset.id, 'two-day');
  assert.ok(report.selection.candidates.every((candidate) => candidate.training.qualifies));
  assert.equal(report.primary.pair.join('/'), 'DOGEUSDT/XRPUSDT');
  assert.equal(report.independentPair.pair.join('/'), 'LTCUSDT/BCHUSDT');

  for (const book of [report.primary, report.independentPair]) {
    for (const key of periodKeys) {
      const period = book.periods[key];
      assert.ok(period);
      for (const field of ['capital', 'net', 'fees', 'slip', 'funding', 'basis', 'drawdown', 'roundTrips', 'hold', 'points']) assert.ok(field in period);
      assert.ok(period.points.length > 0);
      assert.deepEqual(Object.keys(period.points[0]).sort(), pointKeys);
      assert.ok(period.points.every((point) => Number.isFinite(point.nav) && Number.isFinite(point.hold)));
    }
  }
});
