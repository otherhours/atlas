import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scatterData } from '../src/client/scatter.js';

test('plots valid pairs, retaining overlaps and reporting exclusions', () => {
  const rows = [{ x: 1, y: 2 }, { x: 1, y: 2 }, { x: null, y: 3 }, { x: 2, y: Infinity }];
  const result = scatterData(rows, 'x', 'y');
  assert.equal(result.omitted, 2);
  assert.deepEqual(result.points.map(({ x, y }) => [x, y]), [[0.5, 0.5], [0.5, 0.5]]);
  assert.equal(result.points[1].row, rows[1]);
});

test('scales extreme and negative values without overflow', () => {
  const result = scatterData([{ x: -Number.MAX_VALUE, y: -2 }, { x: Number.MAX_VALUE, y: 4 }], 'x', 'y');
  assert.deepEqual(result.points.map(({ x, y }) => [x, y]), [[0, 0], [1, 1]]);
  assert.deepEqual(scatterData([], 'x', 'y'), { points: [], omitted: 0 });
});
