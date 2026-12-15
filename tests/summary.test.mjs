import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../src/client/summary.js';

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
