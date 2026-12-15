import test from 'node:test';
import assert from 'node:assert/strict';
import { metricData, sparkCoordinates } from '../src/client/metrics.js';

const fields = { at: 'timestamp', amount: 'number' };
const rows = [
  { at: '2026-02-02T03:00:00Z', amount: 8 },
  { at: '2026-02-01T12:00:00Z', amount: 0 },
  { at: null, amount: 20 },
  { at: '2026-02-04T07:00:00Z', amount: -2 },
  { at: '2026-02-05T07:00:00Z', amount: null },
];

test('metric averages use individual readings while the sparkline groups by workspace day', () => {
  const metric = metricData(rows, { calculation: 'Average', date: 'at', measure: 'amount' }, fields, 'America/New_York');
  assert.equal(metric.omitted, 2);
  assert.equal(metric.value, 2);
  assert.deepEqual(metric.points, [{ day: '2026-02-01', value: 4 }, { day: '2026-02-04', value: -2 }]);
  assert.deepEqual(metric.records, [rows[3], rows[0], rows[1]]);
});

test('latest uses the last valid instant, counts keep null measures and empty counts are zero', () => {
  const latest = metricData(rows, { calculation: 'Latest', date: 'at', measure: 'amount' }, fields, 'America/New_York');
  assert.equal(latest.value, -2);
  assert.equal(latest.points[0].value, 8);
  assert.equal(metricData(rows, { calculation: 'Count' }, fields).value, 5);
  assert.equal(metricData([], { calculation: 'Count' }, fields).value, 0);
  assert.equal(metricData([], { calculation: 'Sum', measure: 'amount' }, fields).value, null);
});

test('spark coordinates handle signed, flat, singleton and irregularly spaced samples', () => {
  const points = [1, 2, 5].map(day => ({ day: '2026-01-0' + day, value: 0 }));
  assert.deepEqual(sparkCoordinates(points.slice(0, 1)), [{ x: 100, y: 22 }]);
  assert.deepEqual(sparkCoordinates(points).map(p => p.x), [4, 52, 196]);
  points[0].value = -Number.MAX_VALUE;
  points[2].value = Number.MAX_VALUE;
  assert.deepEqual(sparkCoordinates(points).map(p => p.y), [40, 22, 4]);
});
