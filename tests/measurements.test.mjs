import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measurementStats, convertWeight } from '../src/client/measurements.js';

test('rolling averages use actual readings over seven calendar days and compare adjacent months', () => {
  const points = [
    ['2025-12-01', 70],
    ['2025-12-31', 74],
    ['2026-01-01', 72],
    ['2026-01-07', 74],
  ].map(([date, y]) => ({ x: Date.parse(date), y }));
  const { series, monthly } = measurementStats(points, 'date', 'America/New_York');
  assert.deepEqual(
    series.map((p) => p.average),
    [70, 74, 73, 73],
  );
  assert.equal(monthly, 1);
  assert.equal(measurementStats([points[0]], 'date', 'UTC').monthly, null);
});

test('timestamp months use the workspace timezone and missing months stay empty', () => {
  const points = ['2026-02-28T23:30:00Z', '2026-03-01T01:00:00Z'].map((date, y) => ({
    x: Date.parse(date),
    y,
  }));
  assert.equal(measurementStats(points, 'timestamp', 'America/New_York').monthly, null);
  assert.equal(measurementStats(points, 'timestamp', 'UTC').monthly, 1);
  assert.equal(
    measurementStats([...points, { x: Date.parse('2026-05-10'), y: 3 }], 'timestamp', 'UTC')
      .monthly,
    null,
  );
});

test('unit conversion is reversible and never assumes a missing source unit', () => {
  assert.equal(convertWeight(100, 'lb', 'kg'), 45.359237);
  assert.ok(Math.abs(convertWeight(45.359237, 'kg', 'lb') - 100) < 1e-8);
  assert.equal(convertWeight(150, '', 'kg'), 150);
});
