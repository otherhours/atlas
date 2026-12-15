import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, pivot, calculated } from '../src/client/summary.js';

test('calculations count records but ignore missing values in numeric operations', () => {
  const matches = [-6, 0, null, 3].map(amount => ({ row: { amount } }));
  for (const [op, value] of Object.entries({ Count: 4, Sum: -3, Average: -1, Minimum: -6, Maximum: 3 })) {
    assert.deepEqual(summarize(matches, '', 'amount', op), [{ key: null, rows: 4, value }]);
  }
});

test('group order follows sorted input and an empty bucket has no numeric total', () => {
  const matches = ['__proto__', null, '', 'A', 'A'].map(category => ({
    row: { category, amount: category ? 1 : null },
  }));
  assert.deepEqual(summarize(matches, 'category', 'amount', 'Sum'), [
    { key: '__proto__', rows: 1, value: 1 },
    { key: null, rows: 2, value: null },
    { key: 'A', rows: 2, value: 2 },
  ]);
});

test('pivot totals use the original samples, including zeroes and ignoring missing measures', () => {
  const matches = [
    ['north', 'x', 0], ['north', 'x', 3], ['north', 'y', 9], ['south', 'x', null], [null, 'x', 8],
  ].map(([region, category, amount]) => ({ row: { region, category, amount } }));
  const data = pivot(matches, 'region', 'category', 'amount');
  assert.equal(calculated(data.rows.get('north').total, 'Average'), 4);
  assert.equal(calculated(data.columns.get('x'), 'Average'), 11 / 3);
  assert.equal(calculated(data.grand, 'Average'), 5);
  assert.equal(calculated(data.grand, 'Count'), 5);
  assert.equal(calculated(data.rows.get('south').cells.get('x'), 'Sum'), null);
  assert.equal(data.rows.get('north').cells.get('x').records[1], matches[1].row);
  assert.equal(data.rows.get(null).total.rows, 1);
});

test('high cardinality input keeps the pivot sparse', () => {
  const data = pivot(Array.from({ length: 5000 }, (_, i) => ({ row: { a: i, b: String(i) } })), 'a', 'b');
  assert.equal(data.columns.size, 5000);
  assert.equal(data.rows.size, 5000);
  assert.equal([...data.rows.values()].reduce((n, row) => n + row.cells.size, 0), 5000);
});
