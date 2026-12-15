import test from 'node:test';
import assert from 'node:assert/strict';
import { datedRows, monthShift, monthDays, monthWindow } from '../src/client/dateViews.js';

const project = (rows, type = 'date') => datedRows(rows.map(([start, end], index) => ({
  row: { start, end }, index,
})), { start: type, end: type }, 'start', 'end', 'America/New_York');

test('Monday-first calendar arithmetic handles leap years and year rollover', () => {
  assert.deepEqual(monthDays('2024-02'), { lead: 3, days: 29 });
  assert.deepEqual(monthDays('2025-02'), { lead: 5, days: 28 });
  assert.equal(monthShift('2025-12', 1), '2026-01');
  assert.equal(monthShift('2026-01', -1), '2025-12');
});

test('date-only ranges are inclusive, clipped to month and counted on each occupied day', () => {
  const { dated, missing } = project([
    ['2024-02-29', '2024-03-03'], ['2024-01-25', '2024-02-02'],
    ['2024-02-01'], ['2024-02-10', '2024-02-09'], [null], ['invalid'], ['2024-02-01', 'invalid'],
  ]);
  const model = monthWindow(dated, '2024-02');
  assert.deepEqual(model.items.map(({ left, right }) => [left, right]), [[1,2],[1,1],[29,29]]);
  assert.deepEqual(model.counts.slice(0,3), [2,1,0]);
  assert.equal(model.counts.at(-1), 1);
  assert.equal(missing.length, 4);
  assert.equal(monthWindow(dated, '2024-03').items[0].right, 3);
});

test('timestamp day boundaries respect DST, offsets and microsecond ordering', () => {
  const { dated, missing } = project([
    ['2026-03-09T03:59:59Z'], ['2026-03-09T04:00:00Z'],
    ['2026-03-08T04:59:59Z'], ['2026-03-08T12:00:00.000002Z','2026-03-08T12:00:00.000001Z'],
    ['2026-11-01T01:30:00-05:00'], ['2026-11-01T01:30:00-04:00'],
  ], 'timestamp');
  assert.deepEqual(dated.map(item => item.from), ['2026-03-07','2026-03-08','2026-03-09','2026-11-01','2026-11-01']);
  assert.deepEqual(dated.slice(-2).map(item => item.index), [5,4]);
  assert.equal(missing.length, 1);
});
